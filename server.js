/**
 * Contract Evaluation Monitoring Platform
 * Cloud Run Backend Proxy with Google Cloud IAM Service Account
 */

const express = require('express');
const { google } = require('googleapis');
const { BigQuery } = require('@google-cloud/bigquery');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 8080;

const SPREADSHEET_ID = process.env.SPREADSHEET_ID || '1OuXq9g48pthKwplwGe96QMc3Ol_coa0yrzE_Se-R4hk';
const SHEET_NAME = process.env.SHEET_NAME || 'Contract & Probation Evaluation';

// BigQuery Configuration for Anomaly Detector Cockpit
const BQ_PROJECT_ID = process.env.BQ_PROJECT_ID || 'hris-292403';
const BQ_DATASET = process.env.BQ_DATASET || 'dw_data_quality';
const BQ_TABLE = process.env.BQ_TABLE || 'p_master_employee_data_dq';
const BQ_EXIT_DATASET = process.env.BQ_EXIT_DATASET || 'dw_demography';
const BQ_EXIT_TABLE = process.env.BQ_EXIT_TABLE || 'p_exit_employee';

// In-memory cache (TTL: 60 seconds)
let cache = {
  data: null,
  timestamp: 0,
  ttlMs: 60 * 1000
};

// -------------------------------------------------------------
// Data Normalization & Business Rules
// -------------------------------------------------------------
function parseDateToIso(str) {
  if (!str) return null;
  str = String(str).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const m = str.match(/^(\d{1,2})[-/\s]([A-Za-z]{3,})[-/\s](\d{4})$/);
  if (m) {
    const day = parseInt(m[1], 10);
    const monNames = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
    const monIdx = monNames.indexOf(m[2].toLowerCase().slice(0, 3));
    if (monIdx !== -1) {
      const y = parseInt(m[3], 10);
      const mm = String(monIdx + 1).padStart(2, '0');
      const dd = String(day).padStart(2, '0');
      return `${y}-${mm}-${dd}`;
    }
  }
  const d = new Date(str);
  if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return str;
}

function calcDaysRemaining(endOfContractIso) {
  if (!endOfContractIso) return null;
  const d = new Date(endOfContractIso + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffMs = d.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

function priorityForDays(days, contractType) {
  if (days === null || days === undefined) return null;
  const isProbation = String(contractType || '').toLowerCase().includes('probation');
  if (isProbation) {
    if (days < 8) return 'URGENT';
    if (days <= 15) return 'HIGH';
    if (days <= 30) return 'MEDIUM';
    return 'LOW';
  }
  // Contract (default)
  if (days < 15) return 'URGENT';
  if (days <= 21) return 'HIGH';
  if (days <= 35) return 'MEDIUM';
  return 'LOW';
}

function normalizeRemarks(val) {
  if (!val) return '—';
  const s = String(val).trim().toLowerCase();
  if (s.includes('permanent')) return 'Permanent Employee Assignment';
  if (s.includes('extend')) return 'Contract Extend';
  if (s.includes('end of contract')) return 'End of Contract';
  if (s.includes('end of probation')) return 'End of Probation';
  return String(val).trim();
}

function normalizeWesign(val) {
  if (!val) return 'Not Started';
  const s = String(val).trim().toLowerCase();
  if (s.includes('sent') || s.includes('awaiting')) return 'Sent / Awaiting Signature';
  if (s.includes('pending')) return 'Pending Approval';
  if (s.includes('signed') || /\d{4}/.test(s)) return 'Signed (Dated)';
  if (s === '-' || s === 'not started' || s === '') return 'Not Started';
  return String(val).trim();
}

/**
 * Detect column indexes dynamically from the header row (row 0),
 * falling back to canonical index positions if headers are not found.
 */
function resolveColumnMap(headerRow) {
  const map = {
    id: 0,
    name: 1,
    company: 2,
    supervisor: 3,
    hrbp: 4,
    pic: 5,
    contractType: 6,
    endOfContract: 7,
    smPic: 8,
    remarks: 9,
    status: 10,
    priority: 11,
    pillar: 12,
    position: 13,
    psLevel: 14,
    actionDate: 15,
    reminder1: 16,
    reminder2: 17,
    reminder3: 18,
    wesign: 20,
    slaDays: 21,
    sla: 22
  };

  if (!headerRow || !Array.isArray(headerRow)) return map;

  headerRow.forEach((col, idx) => {
    const h = String(col || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!h) return;

    if (h === 'id' || h === 'no' || h === 'no.' || h.includes('employee id') || h.includes('id contract') || h.includes('personnel number')) map.id = idx;
    else if (h.includes('employee name') || h === 'name' || h === 'nama') map.name = idx;
    else if (h.includes('company') || h === 'pt') map.company = idx;
    else if (h.includes('supervisor') || h.includes('atasan')) map.supervisor = idx;
    else if (h.includes('hrbp')) map.hrbp = idx;
    else if (h === 'pic' || (h.includes('pic') && !h.includes('sm pic'))) map.pic = idx;
    else if (h.includes('work contract') || h.includes('contract type') || h.includes('tipe')) map.contractType = idx;
    else if (h.includes('end of contract') || h.includes('contract end') || h.includes('eoc')) map.endOfContract = idx;
    else if (h.includes('sm pic') || h === 'sm_pic') map.smPic = idx;
    else if (h.includes('remarks') || h.includes('stage') || h.includes('process stage')) map.remarks = idx;
    else if (h === 'status' || h.includes('status evaluasi')) map.status = idx;
    else if (h.includes('priority') || h === 'prioritas') map.priority = idx;
    else if (h.includes('pillar') || h.includes('pilar')) map.pillar = idx;
    else if (h.includes('position') || h.includes('jabatan')) map.position = idx;
    else if (h.includes('ps level') || h.includes('level')) map.psLevel = idx;
    else if (h.includes('action sap') || h.includes('action date') || h.includes('sap date')) map.actionDate = idx;
    else if (h.includes('reminder 1') || h === 'rem 1') map.reminder1 = idx;
    else if (h.includes('reminder 2') || h === 'rem 2') map.reminder2 = idx;
    else if (h.includes('reminder 3') || h === 'rem 3') map.reminder3 = idx;
    else if (h.includes('wesign') || h.includes('we sign')) map.wesign = idx;
    else if (h.includes('sla days') || h.includes('days sla')) map.slaDays = idx;
    else if (h === 'sla') map.sla = idx;
  });

  return map;
}

function convertRowsToRecords(rows) {
  if (!rows || rows.length < 2) return [];

  const colMap = resolveColumnMap(rows[0]);
  const records = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !row[colMap.name] || !String(row[colMap.name]).trim()) continue;

    const endOfContract = parseDateToIso(row[colMap.endOfContract]);
    const status = (row[colMap.status] || '').trim();
    const daysRemaining = calcDaysRemaining(endOfContract);

    const rem1 = parseDateToIso(row[colMap.reminder1]);
    const rem2 = parseDateToIso(row[colMap.reminder2]);
    const rem3 = parseDateToIso(row[colMap.reminder3]);
    let remCount = 0;
    if (rem1) remCount++;
    if (rem2) remCount++;
    if (rem3) remCount++;

    const contractType = row[colMap.contractType] ? String(row[colMap.contractType]).trim() : 'Contract';
    let priority = (row[colMap.priority] || '').trim().toUpperCase() || null;
    if (status === 'On Progress' && daysRemaining !== null) {
      priority = priorityForDays(daysRemaining, contractType);
    }

    records.push({
      id: row[colMap.id] ? (parseInt(row[colMap.id], 10) || row[colMap.id]) : null,
      name: row[colMap.name] ? String(row[colMap.name]).trim() : '',
      company: row[colMap.company] ? String(row[colMap.company]).trim() : '',
      supervisor: row[colMap.supervisor] ? String(row[colMap.supervisor]).trim() : null,
      hrbp: row[colMap.hrbp] ? String(row[colMap.hrbp]).trim() : null,
      pic: row[colMap.pic] ? String(row[colMap.pic]).trim() : null,
      contractType: contractType,
      endOfContract: endOfContract,
      daysRemaining: daysRemaining,
      smPic: row[colMap.smPic] ? String(row[colMap.smPic]).trim() : null,
      remarks: normalizeRemarks(row[colMap.remarks]),
      status: status,
      priority: priority,
      pillar: row[colMap.pillar] ? String(row[colMap.pillar]).trim() : 'Unassigned',
      position: row[colMap.position] ? String(row[colMap.position]).trim() : null,
      psLevel: row[colMap.psLevel] ? String(row[colMap.psLevel]).trim() : null,
      actionDate: parseDateToIso(row[colMap.actionDate]),
      reminder1: rem1,
      reminder2: rem2,
      reminder3: rem3,
      reminderCount: remCount,
      wesign: normalizeWesign(row[colMap.wesign]),
      slaDays: row[colMap.slaDays] ? parseInt(row[colMap.slaDays], 10) : null,
      sla: row[colMap.sla] ? String(row[colMap.sla]).trim() : null
    });
  }

  return records;
}

// -------------------------------------------------------------
// Hiring Module Parser
// Headers: NIK | Name | Effective Date | Month | Action Type | Reason for Action | Company Code | Company Name | Position Code | Position Name | Request Date | Changed On | Changed by | SLA | Employee Group | Global ID | Manage By | CV | KTP | KK | NPWP | IJAZAH | BUKU REKENING | Notes
// -------------------------------------------------------------
function convertHiringRows(rows) {
  if (!rows || rows.length < 2) return [];

  const header = rows[0].map(h => String(h || '').replace(/[\r\n]+/g, ' ').trim().toLowerCase());
  const idx = {
    nik: header.findIndex(h => h === 'nik'),
    name: header.findIndex(h => h === 'name' || h.includes('nama')),
    effectiveDate: header.findIndex(h => h.includes('effective date')),
    month: header.findIndex(h => h === 'month' || h.includes('bulan')),
    actionType: header.findIndex(h => h.includes('action type')),
    reason: header.findIndex(h => h.includes('reason')),
    companyCode: header.findIndex(h => h.includes('company code') || (h.includes('company') && h.includes('code'))),
    companyName: header.findIndex(h => h.includes('company name') || (h.includes('company') && !h.includes('code'))),
    positionCode: header.findIndex(h => h.includes('position code') || (h.includes('position') && h.includes('code'))),
    positionName: header.findIndex(h => h.includes('position name') || (h.includes('position') && !h.includes('code'))),
    requestDate: header.findIndex(h => h.includes('request date')),
    changedOn: header.findIndex(h => h.includes('changed on')),
    changedBy: header.findIndex(h => h.includes('changed by')),
    sla: header.findIndex(h => h === 'sla'),
    employeeGroup: header.findIndex(h => h.includes('employee group')),
    globalId: header.findIndex(h => h.includes('global id')),
    manageBy: header.findIndex(h => h.includes('manage by')),
    cv: header.findIndex(h => h === 'cv'),
    ktp: header.findIndex(h => h === 'ktp'),
    kk: header.findIndex(h => h === 'kk'),
    npwp: header.findIndex(h => h === 'npwp'),
    ijazah: header.findIndex(h => h === 'ijazah'),
    bukuRekening: header.findIndex(h => h.includes('buku rekening') || h.includes('rekening')),
    notes: header.findIndex(h => h === 'notes' || h.includes('keterangan'))
  };

  // Fallbacks if not found by name
  if (idx.nik === -1) idx.nik = 0;
  if (idx.name === -1) idx.name = 1;
  if (idx.effectiveDate === -1) idx.effectiveDate = 2;
  if (idx.month === -1) idx.month = 3;
  if (idx.actionType === -1) idx.actionType = 4;
  if (idx.reason === -1) idx.reason = 5;
  if (idx.companyCode === -1) idx.companyCode = 6;
  if (idx.companyName === -1) idx.companyName = 7;
  if (idx.positionCode === -1) idx.positionCode = 8;
  if (idx.positionName === -1) idx.positionName = 9;
  if (idx.requestDate === -1) idx.requestDate = 10;
  if (idx.changedOn === -1) idx.changedOn = 11;
  if (idx.changedBy === -1) idx.changedBy = 12;
  if (idx.sla === -1) idx.sla = 13;
  if (idx.employeeGroup === -1) idx.employeeGroup = 14;
  if (idx.manageBy === -1) idx.manageBy = 16;
  if (idx.cv === -1) idx.cv = 17;
  if (idx.ktp === -1) idx.ktp = 18;
  if (idx.kk === -1) idx.kk = 19;
  if (idx.npwp === -1) idx.npwp = 20;
  if (idx.ijazah === -1) idx.ijazah = 21;
  if (idx.bukuRekening === -1) idx.bukuRekening = 22;
  if (idx.notes === -1) idx.notes = 23;

  function isDocYes(val) {
    if (!val) return false;
    const s = String(val).trim().toLowerCase();
    return s === 'yes' || s === 'y' || s === 'v' || s === 'ok' || s === 'ada' || s === 'complete' || s === '1';
  }

  const records = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !row[idx.name] || !String(row[idx.name]).trim()) continue;

    const cvOk = isDocYes(row[idx.cv]);
    const ktpOk = isDocYes(row[idx.ktp]);
    const kkOk = isDocYes(row[idx.kk]);
    const npwpOk = isDocYes(row[idx.npwp]);
    const ijazahOk = isDocYes(row[idx.ijazah]);
    const rekOk = isDocYes(row[idx.bukuRekening]);
    const docsComplete = [cvOk, ktpOk, kkOk, npwpOk, ijazahOk, rekOk].filter(Boolean).length;

    const rawNik = row[idx.nik] ? String(row[idx.nik]).trim() : '';
    const hasNik = Boolean(rawNik && rawNik !== '-');

    records.push({
      id: hasNik ? rawNik : `H-${r}`,
      nik: hasNik ? rawNik : '',
      hasNik: hasNik,
      name: String(row[idx.name]).trim(),
      effectiveDate: parseDateToIso(row[idx.effectiveDate]),
      month: row[idx.month] ? String(row[idx.month]).trim() : '',
      actionType: row[idx.actionType] ? String(row[idx.actionType]).trim() : 'Hiring',
      reason: row[idx.reason] ? String(row[idx.reason]).trim() : '—',
      companyCode: row[idx.companyCode] ? String(row[idx.companyCode]).trim() : '',
      companyName: row[idx.companyName] ? String(row[idx.companyName]).trim() : 'Unassigned',
      positionCode: row[idx.positionCode] ? String(row[idx.positionCode]).trim() : '',
      positionName: row[idx.positionName] ? String(row[idx.positionName]).trim() : '—',
      requestDate: parseDateToIso(row[idx.requestDate]),
      changedOn: parseDateToIso(row[idx.changedOn]),
      changedBy: row[idx.changedBy] ? String(row[idx.changedBy]).trim() : '',
      sla: (row[idx.sla] || '').trim().toLowerCase().includes('over') ? 'Over SLA' : 'Within SLA',
      employeeGroup: row[idx.employeeGroup] ? String(row[idx.employeeGroup]).trim() : 'Regular',
      manageBy: (row[idx.manageBy] || '').trim().toLowerCase().includes('non') ? 'Non SM' : 'SM',
      docs: {
        cv: cvOk,
        ktp: ktpOk,
        kk: kkOk,
        npwp: npwpOk,
        ijazah: ijazahOk,
        bukuRekening: rekOk,
        count: docsComplete,
        percent: Math.round((docsComplete / 6) * 100),
        isComplete: docsComplete === 6
      },
      notes: row[idx.notes] ? String(row[idx.notes]).trim() : ''
    });
  }
  return records;
}

// -------------------------------------------------------------
// Separation Module Parser
// Headers: Personnel Number | Full Name | Company Code | Company Name | Last Working Date | Month | HR BU | SM PIC | Channel | Offboarding Status | Exit Clearance Status | Document Status | Document Receiver | Document Date Send | Deadline | Priority | SLA | Notes | Auto completed exit clearance
// -------------------------------------------------------------
function convertSeparationRows(rows) {
  if (!rows || rows.length < 2) return [];

  const header = rows[0].map(h => String(h || '').replace(/[\r\n]+/g, ' ').trim().toLowerCase());
  const idx = {
    personnelNumber: header.findIndex(h => h.includes('personnel') || h.includes('number') || h === 'nik'),
    name: header.findIndex(h => h.includes('full name') || h === 'name' || h.includes('nama')),
    companyCode: header.findIndex(h => h.includes('company code') || (h.includes('company') && h.includes('code'))),
    companyName: header.findIndex(h => h.includes('company name') || (h.includes('company') && !h.includes('code'))),
    lastWorkingDate: header.findIndex(h => h.includes('last working') || h.includes('lwd')),
    month: header.findIndex(h => h === 'month' || h.includes('bulan')),
    hrBu: header.findIndex(h => h.includes('hr bu') || h.includes('hrbp')),
    smPic: header.findIndex(h => h.includes('sm pic') || (h.includes('pic') && !h.includes('sm')) || h === 'pic'),
    channel: header.findIndex(h => h.includes('channel')),
    offboardingStatus: header.findIndex(h => h.includes('offboarding status')),
    exitClearanceStatus: header.findIndex(h => h.includes('exit clearance status') || h.includes('clearance status')),
    documentStatus: header.findIndex(h => h.includes('document status')),
    documentReceiver: header.findIndex(h => h.includes('document receiver')),
    documentDateSend: header.findIndex(h => h.includes('date send') || h.includes('document date')),
    deadline: header.findIndex(h => h.includes('deadline')),
    priority: header.findIndex(h => h.includes('priority') || h.includes('prioritas')),
    sla: header.findIndex(h => h === 'sla'),
    notes: header.findIndex(h => h === 'notes' || h.includes('catatan')),
    autoComplete: header.findIndex(h => h.includes('auto complete'))
  };

  // Fallbacks if not found by name
  if (idx.personnelNumber === -1) idx.personnelNumber = 0;
  if (idx.name === -1) idx.name = 1;
  if (idx.companyCode === -1) idx.companyCode = 2;
  if (idx.companyName === -1) idx.companyName = 3;
  if (idx.lastWorkingDate === -1) idx.lastWorkingDate = 4;
  if (idx.month === -1) idx.month = 5;
  if (idx.hrBu === -1) idx.hrBu = 6;
  if (idx.smPic === -1) idx.smPic = 7;
  if (idx.channel === -1) idx.channel = 8;
  if (idx.offboardingStatus === -1) idx.offboardingStatus = 9;
  if (idx.exitClearanceStatus === -1) idx.exitClearanceStatus = 10;
  if (idx.documentStatus === -1) idx.documentStatus = 11;
  if (idx.documentReceiver === -1) idx.documentReceiver = 12;
  if (idx.documentDateSend === -1) idx.documentDateSend = 13;
  if (idx.deadline === -1) idx.deadline = 14;
  if (idx.priority === -1) idx.priority = 15;
  if (idx.sla === -1) idx.sla = 16;
  if (idx.notes === -1) idx.notes = 18;

  const records = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !row[idx.name] || !String(row[idx.name]).trim()) continue;

    const lwd = parseDateToIso(row[idx.lastWorkingDate]);
    const deadline = parseDateToIso(row[idx.deadline]);
    const daysToDeadline = deadline ? calcDaysRemaining(deadline) : (lwd ? calcDaysRemaining(lwd) : null);

    let priority = (row[idx.priority] || '').trim().toUpperCase();
    if (!priority && daysToDeadline !== null) {
      priority = priorityForDays(daysToDeadline);
    }

    records.push({
      id: row[idx.personnelNumber] ? String(row[idx.personnelNumber]).trim() : `S-${r}`,
      name: String(row[idx.name]).trim(),
      companyCode: row[idx.companyCode] ? String(row[idx.companyCode]).trim() : '',
      companyName: row[idx.companyName] ? String(row[idx.companyName]).trim() : 'Unassigned',
      lastWorkingDate: lwd,
      month: row[idx.month] ? String(row[idx.month]).trim() : '',
      hrBu: row[idx.hrBu] ? String(row[idx.hrBu]).trim() : '—',
      smPic: row[idx.smPic] ? String(row[idx.smPic]).trim() : 'Unassigned',
      channel: row[idx.channel] ? String(row[idx.channel]).trim() : '—',
      offboardingStatus: row[idx.offboardingStatus] ? String(row[idx.offboardingStatus]).trim() : 'In Progress',
      exitClearanceStatus: row[idx.exitClearanceStatus] ? String(row[idx.exitClearanceStatus]).trim() : 'Pending',
      documentStatus: row[idx.documentStatus] ? String(row[idx.documentStatus]).trim() : 'Not Sent',
      documentReceiver: row[idx.documentReceiver] ? String(row[idx.documentReceiver]).trim() : '',
      documentDateSend: parseDateToIso(row[idx.documentDateSend]),
      deadline: deadline,
      daysToDeadline: daysToDeadline,
      priority: priority || 'MEDIUM',
      sla: row[idx.sla] ? String(row[idx.sla]).trim() : 'Within SLA',
      notes: row[idx.notes] ? String(row[idx.notes]).trim() : ''
    });
  }
  return records;
}

// -------------------------------------------------------------
// Movement Module Parser
// Row 0: Group labels ("Before", "After")
// Row 1: NIK | Emp Name | Source | Action | Submission Date | Effective Date | Created By | Movement Type | Movement Category | Group | Cost Center | BU/Directorate | Group | Cost Center | BU/Directorate | ptfStatus | SM PIC | SAP Action Date | Remarks
// -------------------------------------------------------------
function convertMovementRows(rows) {
  if (!rows || rows.length < 2) return [];

  // Detect whether header is on row 0 or row 1
  const r0 = (rows[0] || []).map(h => String(h || '').replace(/[\r\n]+/g, ' ').trim().toLowerCase());
  const r1 = (rows[1] || []).map(h => String(h || '').replace(/[\r\n]+/g, ' ').trim().toLowerCase());
  let headerRowIdx = 0;
  let header = r0;
  if (!r0.some(h => h === 'nik' || h.includes('emp name')) && r1.some(h => h === 'nik' || h.includes('emp name'))) {
    headerRowIdx = 1;
    header = r1;
  }

  // Find duplicate columns (Before vs After)
  const ccIndices = [];
  const grpIndices = [];
  const buIndices = [];
  header.forEach((h, i) => {
    if (h.includes('cost center')) ccIndices.push(i);
    if (h === 'group') grpIndices.push(i);
    if (h.includes('bu/directorate') || h.includes('directorate')) buIndices.push(i);
  });

  const idx = {
    nik: header.findIndex(h => h === 'nik' || h.includes('personnel')),
    name: header.findIndex(h => h.includes('emp name') || h === 'name' || h.includes('nama')),
    source: header.findIndex(h => h === 'source'),
    action: header.findIndex(h => h === 'action'),
    submissionDate: header.findIndex(h => h.includes('submission date')),
    effectiveDate: header.findIndex(h => h.includes('effective date')),
    createdBy: header.findIndex(h => h.includes('created by')),
    movementType: header.findIndex(h => h.includes('movement type')),
    movementCategory: header.findIndex(h => h.includes('movement category') || h.includes('category')),
    groupBefore: grpIndices.length > 0 ? grpIndices[0] : 9,
    companyBefore: ccIndices.length > 0 ? ccIndices[0] : 10,
    buBefore: buIndices.length > 0 ? buIndices[0] : 11,
    groupAfter: grpIndices.length > 1 ? grpIndices[1] : 12,
    companyAfter: ccIndices.length > 1 ? ccIndices[1] : (ccIndices.length > 0 ? ccIndices[0] : 13),
    buAfter: buIndices.length > 1 ? buIndices[1] : 14,
    ptfStatus: header.findIndex(h => h.includes('ptfstatus') || h.includes('ptf status')),
    smPic: header.findIndex(h => h.includes('sm pic') || h === 'pic'),
    sapActionDate: header.findIndex(h => h.includes('sap action date') || h.includes('action date')),
    remarks: header.findIndex(h => h.includes('remarks') || h.includes('notes'))
  };

  if (idx.nik === -1) idx.nik = 0;
  if (idx.name === -1) idx.name = 1;
  if (idx.source === -1) idx.source = 2;
  if (idx.action === -1) idx.action = 3;
  if (idx.submissionDate === -1) idx.submissionDate = 4;
  if (idx.effectiveDate === -1) idx.effectiveDate = 5;
  if (idx.createdBy === -1) idx.createdBy = 6;
  if (idx.movementType === -1) idx.movementType = 7;
  if (idx.movementCategory === -1) idx.movementCategory = 8;
  if (idx.ptfStatus === -1) idx.ptfStatus = 15;
  if (idx.smPic === -1) idx.smPic = 16;
  if (idx.sapActionDate === -1) idx.sapActionDate = 17;
  if (idx.remarks === -1) idx.remarks = 18;

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const records = [];
  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !row[idx.name] || !String(row[idx.name]).trim()) continue;

    const effDate = parseDateToIso(row[idx.effectiveDate]);
    const subDate = parseDateToIso(row[idx.submissionDate]);
    const sapDate = parseDateToIso(row[idx.sapActionDate]);
    const isCompleted = Boolean(sapDate && /^\d{4}-\d{2}-\d{2}$/.test(sapDate));
    const daysToEffective = calcDaysRemaining(effDate);

    let month = '';
    if (effDate && /^\d{4}-\d{2}-\d{2}$/.test(effDate)) {
      const mNum = parseInt(effDate.slice(5, 7), 10);
      if (mNum >= 1 && mNum <= 12) month = `${mNum}. ${monthNames[mNum - 1]}`;
    }

    const compAfter = row[idx.companyAfter] ? String(row[idx.companyAfter]).trim() : '';
    const compBefore = row[idx.companyBefore] ? String(row[idx.companyBefore]).trim() : '';
    const companyName = compAfter || compBefore || 'Unassigned';

    let sla = 'On Progress';
    if (isCompleted) {
      sla = (effDate && sapDate <= effDate) ? 'Within SLA' : 'Over SLA';
    }

    records.push({
      id: row[idx.nik] ? String(row[idx.nik]).trim() : `M-${r}`,
      name: String(row[idx.name]).trim(),
      source: row[idx.source] ? String(row[idx.source]).trim() : '—',
      action: row[idx.action] ? String(row[idx.action]).trim() : '—',
      submissionDate: subDate,
      effectiveDate: effDate,
      daysToEffective: daysToEffective,
      month: month,
      createdBy: row[idx.createdBy] ? String(row[idx.createdBy]).trim() : '',
      movementType: row[idx.movementType] ? String(row[idx.movementType]).trim() : '—',
      movementCategory: row[idx.movementCategory] ? String(row[idx.movementCategory]).trim() : 'Uncategorized',
      groupBefore: row[idx.groupBefore] ? String(row[idx.groupBefore]).trim() : '',
      companyBefore: compBefore,
      buBefore: row[idx.buBefore] ? String(row[idx.buBefore]).trim() : '',
      groupAfter: row[idx.groupAfter] ? String(row[idx.groupAfter]).trim() : '',
      companyAfter: compAfter,
      companyName: companyName,
      buAfter: row[idx.buAfter] ? String(row[idx.buAfter]).trim() : '',
      ptfStatus: row[idx.ptfStatus] ? String(row[idx.ptfStatus]).trim() : '—',
      smPic: row[idx.smPic] ? String(row[idx.smPic]).trim() : 'Unassigned',
      sapActionDate: sapDate,
      isCompleted: isCompleted,
      sla: sla,
      remarks: row[idx.remarks] ? String(row[idx.remarks]).trim() : ''
    });
  }
  return records;
}

// -------------------------------------------------------------
// Google Sheets API Service
// -------------------------------------------------------------
async function fetchSheetData(targetSheetName) {
  const auth = new google.auth.GoogleAuth({
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly']
  });

  const sheets = google.sheets({ version: 'v4', auth });
  const sheetToFetch = targetSheetName || SHEET_NAME;

  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `'${sheetToFetch}'!A1:Z`
    });
    return { rows: res.data.values || [], sheetName: sheetToFetch };
  } catch (err) {
    console.warn(`Fetch range '${sheetToFetch}' failed, querying sheet metadata...`, err.message);
    const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID });
    const allSheets = (meta.data && meta.data.sheets) ? meta.data.sheets.map(s => s.properties.title) : [];
    console.log(`Available sheet tabs in document: ${allSheets.join(', ')}`);

    // Cari sheet yang mengandung kata target
    const targetLower = sheetToFetch.toLowerCase();
    const matchedSheet = allSheets.find(t => t.toLowerCase().includes(targetLower)) ||
                         allSheets.find(t => t.toLowerCase().includes('contract') || t.toLowerCase().includes('probation')) ||
                         allSheets[0];
    console.log(`Smart matched sheet: '${matchedSheet}'`);

    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `'${matchedSheet}'!A1:Z`
    });
    return { rows: res.data.values || [], sheetName: matchedSheet };
  }
}

// -------------------------------------------------------------
// API Endpoints
// -------------------------------------------------------------
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'contract-evaluation-monitoring',
    timestamp: new Date().toISOString()
  });
});

app.get('/api/sheets', async (req, res) => {
  try {
    const auth = new google.auth.GoogleAuth({
      scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly']
    });
    const sheets = google.sheets({ version: 'v4', auth });
    const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID });
    const tabs = (meta.data && meta.data.sheets) ? meta.data.sheets.map(s => ({
      title: s.properties.title,
      sheetId: s.properties.sheetId,
      rowCount: s.properties.gridProperties ? s.properties.gridProperties.rowCount : null,
      colCount: s.properties.gridProperties ? s.properties.gridProperties.columnCount : null
    })) : [];

    // Jika diminta sample header untuk tab tertentu
    const tabName = req.query.tab;
    if (tabName) {
      const dataRes = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: `'${tabName}'!A1:Z5`
      });
      return res.json({ tabs, requestedTab: tabName, sampleRows: dataRes.data.values || [] });
    }

    res.json({ spreadsheetId: SPREADSHEET_ID, tabs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/data', async (req, res) => {
  try {
    const requestedModule = (req.query.module || '').toLowerCase();
    let requestedSheet = req.query.sheet || null;

    if (requestedModule === 'hiring') {
      requestedSheet = 'Hiring';
    } else if (requestedModule === 'movement') {
      requestedSheet = 'Movement';
    } else if (requestedModule === 'separation') {
      requestedSheet = 'Separation';
    } else if (requestedModule === 'contract') {
      requestedSheet = 'Contract & Probation Evaluation';
    }

    const now = Date.now();
    const cacheKey = requestedSheet || 'default';
    if (!cache[cacheKey]) cache[cacheKey] = { data: null, timestamp: 0 };

    if (cache[cacheKey].data && (now - cache[cacheKey].timestamp < cache.ttlMs) && !req.query.force) {
      return res.json(cache[cacheKey].data);
    }

    console.log(`[Proxy] Fetching live sheet data via Service Account (${SPREADSHEET_ID}) for '${requestedSheet || SHEET_NAME}'...`);
    const { rows, sheetName: actualSheet } = await fetchSheetData(requestedSheet);

    let records = [];
    const actualLower = actualSheet.toLowerCase();
    if (actualLower.includes('hiring')) {
      records = convertHiringRows(rows);
    } else if (actualLower.includes('movement')) {
      records = convertMovementRows(rows);
    } else if (actualLower.includes('separation')) {
      records = convertSeparationRows(rows);
    } else {
      records = convertRowsToRecords(rows);
    }

    const today = new Date().toISOString().slice(0, 10);

    const result = {
      asOf: today,
      module: actualLower.includes('hiring') ? 'hiring' : (actualLower.includes('movement') ? 'movement' : (actualLower.includes('separation') ? 'separation' : 'contract')),
      sheetName: actualSheet,
      headers: rows.length > 0 ? rows[0] : [],
      records: records,
      source: 'gsheet-proxy',
      total: records.length,
      cachedAt: new Date(now).toISOString()
    };

    cache[cacheKey].data = result;
    cache[cacheKey].timestamp = now;

    console.log(`[Proxy] Success! Returning ${records.length} records from sheet '${actualSheet}' for module '${result.module}'.`);
    res.json(result);
  } catch (err) {
    console.error('[Proxy Error] Failed to fetch from Google Sheets:', err.message);

    // Fallback to local snapshot
    let snapFile = 'snapshot.json';
    if (requestedModule === 'hiring') snapFile = 'snapshot_hiring.json';
    else if (requestedModule === 'movement') snapFile = 'snapshot_movement.json';
    else if (requestedModule === 'separation') snapFile = 'snapshot_separation.json';

    const snapPath = path.join(__dirname, 'data', snapFile);
    if (fs.existsSync(snapPath)) {
      console.log(`[Proxy] Serving fallback ${snapFile}...`);
      let snapRaw = fs.readFileSync(snapPath, 'utf8');
      if (snapRaw.charCodeAt(0) === 0xFEFF) snapRaw = snapRaw.slice(1);
      const snap = JSON.parse(snapRaw);
      return res.json({
        asOf: snap.asOf,
        module: requestedModule || 'contract',
        records: snap.records,
        source: 'snapshot-fallback',
        error: err.message
      });
    }

    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// SM PIC Lookup Resolver (Synced with Google Sheet 'Mapping PIC' Tab)
// -------------------------------------------------------------
function normCompanyKey(str) {
  return String(str || '')
    .toUpperCase()
    .replace(/^PT\.?\s+/i, '')
    .replace(/\bTBK\.?\b/gi, '')
    .replace(/[^A-Z0-9]/g, '');
}

const DEFAULT_SM_PIC_BY_CODE = {
  '1000': 'Hilda', '2000': 'Hilda', '2100': 'Hilda', '2300': 'Via',
  '3000': 'Hilda', '3401': 'Hilda', '5000': 'Bunga', '5200': 'Bunga',
  '5905': 'Bunga', '7003': 'Via', '7004': 'Via', '7007': 'Via',
  '7012': 'Via', '7019': 'Via', '7032': 'Era', '7036': 'Via',
  '7040': 'Via', '7048': 'Via', '7050': 'Via', '7052': 'Via',
  '7061': 'Via', '7072': 'Via', '7079': 'Era', '7080': 'Bunga',
  '7081': 'Bunga', '7084': 'Bunga', '7086': 'Bunga', '7087': 'Bunga',
  '7106': 'Bunga', '7114': 'Era', '7118': 'Bunga', '7120': 'Era',
  '7122': 'Hilda', '7125': 'Era', '7127': 'Via', '7129': 'Bunga',
  '7132': 'Bunga', '7133': 'Hilda', '7134': 'Era', '7136': 'Era',
  '7137': 'Era', '7138': 'Era', '7139': 'Era', '7142': 'Via',
  '7143': 'Via', '7144': 'Bunga', '7145': 'Bunga', '7151': 'Bunga',
  '7201': 'Bunga', '7202': 'Hilda', '7203': 'Hilda', '7204': 'Bunga',
  '7205': 'Bunga', '8017': 'Via', '8018': 'Via',
  'E111': 'Era', 'E221': 'Era', 'E300': 'Era', 'E310': 'Era'
};

const DEFAULT_SM_PIC_BY_NAME = {
  'PT. BERAU COAL ENERGY': 'Hilda',
  'PT. BERAU COAL ENERGY TBK.': 'Hilda',
  'PT. ARMADIAN TRITUNGGAL': 'Hilda',
  'PT. MUTIARA TANJUNG LESTARI': 'Hilda',
  'PT. KARUNIA MUTIARA MITRA': 'Via',
  'PT. BERAU COAL': 'Hilda',
  'POLITEKNIK SINAR MAS BERAU COAL': 'Hilda',
  'PT. SINARMAS MULTIFINANCE': 'Bunga',
  'AB SINAR MAS MULTIFINANCE': 'Bunga',
  'AB SINARMAS MULTIFINANCE': 'Bunga',
  'PT. BORNEO INDOBARA': 'Via',
  'PT. KUANSING INTI MAKMUR': 'Via',
  'PT. BUNGO BARA UTAMA': 'Via',
  'PT. ROUNDHILL CAPITAL INDONESIA': 'Via',
  'PT. BUANA BARA EKAPRATAMA': 'Via',
  'PT. ALDIRACITA SEKURITAS': 'Era',
  'PT. KIRANA CHATULISTIWA': 'Via',
  'PT. GERAK BANGUN UTAMA': 'Via',
  'PT. HUTAN RINDANG BANUA': 'Via',
  'PT. BUNGO BARA MAKMUR': 'Via',
  'PT. GOLDEN ENERGY MINES': 'Via',
  'PT. GOLDEN ENERGY & RESOURCE': 'Via',
  'PT. BARASENTOSA LESTARI': 'Via',
  'PT. DWI GUNA LAKSANA': 'Via',
  'PT. SURYA TIMUR ALAM RAYA': 'Era',
  'PT. SINARMAS SEKURITAS': 'Bunga',
  'PT. SINARMAS ASSET MANAGEMENT': 'Bunga',
  'PT. BIMA MULTI FINANCE': 'Bunga',
  'PT. NANO MEGANG FUTURES': 'Bunga',
  'PT ASURANSI JIWA STARINVESTAMA': 'Bunga',
  'PT. FESTIVAL CITRA LESTARI': 'Bunga',
  'PT. NARINDO SOLUSI TELEKOMUNIKASI': 'Bunga',
  'PT. PROTEKSI DIGITAL PIALANG ASURANSI': 'Era',
  'PT. TUMBUH BERSAMA NANO': 'Bunga',
  'PT. SEMESTA QUANTUM ETERNITI': 'Hilda',
  'PT. PASAR DANA PINJAMAN': 'Era',
  'PT. NUSAJAYA PERSADATAMA MANDIRI': 'Via',
  'PT. SUBAGA MITRA SOLUSI': 'Bunga',
  'PT. NIRMALA TARUNA': 'Bunga',
  'PT. SUARA KARYA HARMONI': 'Hilda',
  'PT. TRANSPACIFIC FINANCE': 'Era',
  'YAYASAN ITSB': 'Era',
  'ESSENS RENEWABLE PRIVATE LTD.': 'Era',
  'PT. GAN MITRA USAHA': 'Era',
  'PT. STAR POIN INDONESIA': 'Era',
  'RENCANA MULIA BARATAMA': 'Via',
  'PT. WARUNG KONTEN WADAH KREASI': 'Bunga',
  'INDO BARA PRATAMA': 'Via',
  'PT. TIMUR SUBUR': 'Bunga',
  'PT. TANGGUH OPTIMA PRIMA': 'Bunga',
  'PT ETERNAL BUANA CHEMICAL': 'Bunga',
  'WAHANA INTERFOOD NUSANTARA': 'Hilda',
  "PT. D'LANIER GAYA INDONESIA": 'Hilda',
  'PT. ETERINDO NUSA GRAHA': 'Bunga',
  'PT. PETROWIDADA': 'Bunga',
  'PT. MANGGALA ALAM LESTARI': 'Via',
  'PT. ANDALAN SATRIA LESTARI': 'Via',
  'PT. ANDALAN SATRIA CEMERLANG': 'Via',
  'PT. SOLAR ENERGI UTAMA': 'Era',
  'PT. ENERGI JAYA INOVASI': 'Era',
  'PT. SUMBER DAYA PEMBANGUNAN': 'Era',
  'PT. ENERGI INDONESIA BERKARYA': 'Bunga',
  'PT. SINARTAMA GUNITA': 'Era',
  'SINAR MAS MULTIARTHA TBK': 'Bunga',
  'SOLAR UNITED N. PTE. LTD.': 'Era',
  'PT. KREDIT RATING INDONESIA': 'Era',
  'PT. EKA MANUNGGAL PERSADA': 'Via',
  'SUN HOLDING VIETNAM': 'Era',
  'PT. KAWAN CICIL TEKNOLOGI': 'Era',
  'PT. TRISULA KENCANA SAKTI': 'Via',
  'PT. WAHANA RIMBA LESTARI': 'Via',
  'PT. EXPLOITASI ENERGI INDONESIA': 'Via',
  'ALDIRACITA GLOBAL INVESTMENT PTE. LTD': 'Era',
  'PT. ERA MITRA SELARAS': 'Via',
  'PT. PERDANA WAHANA SENTOSA': 'Era',
  'PT. PETRO TRADA NUSANTARA': 'Era',
  'PT. KELOLA MITRA INVESTAMA': 'Era',
  'STAR AELIANA 1 PTE. LTD': 'Era',
  'PT. LAWAKI TIAR RAYA': 'Via',
  'PT. BERKAT NUSANTARA INDAH': 'Via',
  'SHENZHEN OLIVE LINK GLOBAL SUPPLY': 'Era',
  'PT. TEKNO INOVASI BERSAMA': 'Era',
  'PT. SURYA ENERGI BERKARYA': 'Era',
  'HOSANTECH CO., LTD.': 'Era',
  'NANJING FUND': 'Era',
  'FRONTIER RESOURCES PTE. LTD.': 'Era'
};

async function loadSmPicLookup() {
  const byCode = { ...DEFAULT_SM_PIC_BY_CODE };
  const byNormName = {};
  for (const [name, pic] of Object.entries(DEFAULT_SM_PIC_BY_NAME)) {
    byNormName[normCompanyKey(name)] = pic;
  }

  try {
    const { rows } = await fetchSheetData('Mapping PIC');
    if (Array.isArray(rows) && rows.length > 1) {
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r) continue;
        const code = String(r[0] || '').trim().toUpperCase();
        const name = String(r[1] || '').trim();
        const pic = String(r[3] || r[2] || '').trim();
        if (!pic || pic === '?' || pic === '#N/A' || pic.toLowerCase() === 'sm pic') continue;
        if (code) byCode[code] = pic;
        if (name) byNormName[normCompanyKey(name)] = pic;
      }
    }
  } catch (e) {
    // Fallback to built-in Mapping PIC table if Google Sheet is unreachable
  }

  return function resolveSmPic(companyCode, companyName) {
    if (companyCode) {
      const cKey = String(companyCode).trim().toUpperCase();
      if (byCode[cKey]) return byCode[cKey];
    }
    if (companyName) {
      const nKey = normCompanyKey(companyName);
      if (byNormName[nKey]) return byNormName[nKey];
      for (const [k, pic] of Object.entries(byNormName)) {
        if (k.length >= 10 && (nKey.startsWith(k) || k.startsWith(nKey))) {
          return pic;
        }
      }
    }
    return '—';
  };
}

// -------------------------------------------------------------
// BigQuery Anomaly Detector Cockpit Endpoint (Hybrid DB Architecture)
// Target Table: `hris-292403.dw_data_quality.p_master_employee_data_dq`
// -------------------------------------------------------------
let bqCache = {
  data: null,
  timestamp: 0,
  ttlMs: 5 * 60 * 1000 // 5 minutes cache for BigQuery
};

function buildBqAnomalyQuery(fullTableId, fullExitTableId) {
  return `
    WITH latest_keys AS (
      SELECT DISTINCT COALESCE(date_key, submission_date) AS snap_key
      FROM \`${fullTableId}\`
      WHERE COALESCE(date_key, submission_date) IS NOT NULL
      ORDER BY snap_key DESC
      LIMIT 2
    ),
    base AS (
      SELECT
        e.* EXCEPT(end_of_contract, date_of_birth, hiring_date, join_date, last_working_date, start_date_in_current_position, last_promotion_date, last_rotation_date),
        IF(e.end_of_contract <= DATE '1900-01-02', NULL, e.end_of_contract) AS end_of_contract,
        IF(e.date_of_birth <= DATE '1900-01-02', NULL, e.date_of_birth) AS date_of_birth,
        IF(e.hiring_date <= DATE '1900-01-02', NULL, e.hiring_date) AS hiring_date,
        IF(e.join_date <= DATE '1900-01-02', NULL, e.join_date) AS join_date,
        IF(e.last_working_date <= DATE '1900-01-02', NULL, e.last_working_date) AS last_working_date,
        IF(e.start_date_in_current_position <= DATE '1900-01-02', NULL, e.start_date_in_current_position) AS start_date_in_current_position,
        IF(e.last_promotion_date <= DATE '1900-01-02', NULL, e.last_promotion_date) AS last_promotion_date,
        IF(e.last_rotation_date <= DATE '1900-01-02', NULL, e.last_rotation_date) AS last_rotation_date,
        COALESCE(e.date_key, e.submission_date) AS snap_key,
        COALESCE(
          SAFE.PARSE_DATE('%Y%m%d', CAST(COALESCE(e.date_key, e.submission_date) AS STRING)),
          CURRENT_DATE()
        ) AS snap_date,
        COUNT(*) OVER (
          PARTITION BY COALESCE(e.date_key, e.submission_date), e.personnel_number
        ) AS nik_dup_cnt,
        CASE
          WHEN e.date_of_birth > DATE '1900-01-02' AND e.employee_name IS NOT NULL THEN
            COUNT(DISTINCT e.personnel_number) OVER (
              PARTITION BY COALESCE(e.date_key, e.submission_date), LOWER(TRIM(e.employee_name)), e.date_of_birth
            )
          ELSE 1
        END AS name_dob_dup_cnt,
        CASE
          WHEN e.office_email IS NOT NULL AND TRIM(e.office_email) NOT IN ('', '-', 'null', 'NULL', 'N/A') AND STRPOS(e.office_email, '@') > 0 THEN
            COUNT(DISTINCT e.personnel_number) OVER (
              PARTITION BY COALESCE(e.date_key, e.submission_date), LOWER(TRIM(e.office_email))
            )
          ELSE 1
        END AS email_dup_cnt
      FROM \`${fullTableId}\` e
      WHERE COALESCE(e.date_key, e.submission_date) = (SELECT MAX(snap_key) FROM latest_keys)
    ),
    active_niks AS (
      SELECT DISTINCT personnel_number FROM base WHERE personnel_number IS NOT NULL
    ),
    exit_niks AS (
      SELECT
        personnel_number,
        IF(last_working_date <= DATE '1900-01-02', NULL, last_working_date) AS exit_lwd,
        IF(exit_action_date <= DATE '1900-01-02', NULL, exit_action_date) AS exit_action_date,
        exit_type,
        exit_reason,
        rehired_pension
      FROM \`${fullExitTableId}\`
      WHERE personnel_number IS NOT NULL
      QUALIFY ROW_NUMBER() OVER (
        PARTITION BY personnel_number
        ORDER BY COALESCE(IF(last_working_date <= DATE '1900-01-02', NULL, last_working_date), IF(exit_action_date <= DATE '1900-01-02', NULL, exit_action_date)) DESC, date_key DESC
      ) = 1
    ),
    flagged AS (
      SELECT
        b.personnel_number AS nik,
        b.employee_name AS name,
        b.company_code,
        COALESCE(b.company, b.company_code, 'Unassigned') AS company,
        COALESCE(b.management_pillar, b.business_grouping, 'Unassigned') AS pillar,
        COALESCE(b.hrbp_name, '—') AS hrbp_name,
        COALESCE(b.data_source, 'SAP / HRIS') AS source,
        b.work_contract,
        b.end_of_contract,
        b.join_date,
        b.hiring_date,
        b.date_of_birth,
        b.last_working_date,
        b.supervisor_nik,
        b.office_email,
        b.gender,
        b.layer,
        b.ps_level,
        b.position_name,
        b.nationality,
        b.c_level,
        b.critical_position,
        b.ps_level_alignment,
        b.layer_alignment,
        ex.exit_lwd,
        ex.exit_action_date,
        ex.exit_type,
        ex.exit_reason,
        ARRAY_CONCAT(
          -- A01 Kontrak
          IF(LOWER(TRIM(COALESCE(b.work_contract, ''))) = 'permanent' AND b.end_of_contract IS NOT NULL, ['R01'], []),
          IF(LOWER(TRIM(COALESCE(b.work_contract, ''))) IN ('contract', 'probation', 'pkwt') AND b.end_of_contract IS NULL, ['R02'], []),
          IF(LOWER(TRIM(COALESCE(b.work_contract, ''))) NOT IN ('permanent', '') AND b.end_of_contract IS NOT NULL AND b.end_of_contract < b.snap_date, ['R03'], []),
          IF(LOWER(TRIM(COALESCE(b.work_contract, ''))) = 'probation' AND b.join_date IS NOT NULL AND DATE_DIFF(b.snap_date, b.join_date, DAY) > 183, ['R04'], []),
          IF(b.work_contract IS NULL OR TRIM(b.work_contract) IN ('', '-', 'NULL', 'null'), ['R05'], []),

          -- A02 Tanggal (R06 Join date > snapshot & R11 Join vs Hiring di-takeout per review tim SM)
          IF(b.join_date IS NOT NULL AND b.join_date < DATE '1970-01-01', ['R07'], []),
          IF(b.end_of_contract IS NOT NULL AND b.join_date IS NOT NULL AND b.end_of_contract < b.join_date, ['R08'], []),
          IF((b.start_date_in_current_position IS NOT NULL AND b.start_date_in_current_position > b.snap_date)
             OR (b.last_promotion_date IS NOT NULL AND b.last_promotion_date > b.snap_date)
             OR (b.last_rotation_date IS NOT NULL AND b.last_rotation_date > b.snap_date), ['R09'], []),
          IF((b.last_promotion_date IS NOT NULL AND b.hiring_date IS NOT NULL AND b.last_promotion_date < b.hiring_date)
             OR (b.last_rotation_date IS NOT NULL AND b.hiring_date IS NOT NULL AND b.last_rotation_date < b.hiring_date), ['R10'], []),

          -- A03 Usia
          IF(b.date_of_birth IS NULL, ['R12'], []),
          IF(b.date_of_birth IS NOT NULL AND (DATE_DIFF(b.snap_date, b.date_of_birth, YEAR) < 17 OR DATE_DIFF(b.snap_date, b.date_of_birth, YEAR) > 70), ['R13'], []),
          IF(b.date_of_birth IS NOT NULL AND b.join_date IS NOT NULL AND DATE_DIFF(b.join_date, b.date_of_birth, YEAR) < 16, ['R14'], []),

          -- A04 Duplikat
          IF(b.nik_dup_cnt > 1, ['R15'], []),
          IF(b.name_dob_dup_cnt > 1, ['R16'], []),
          IF(b.email_dup_cnt > 1, ['R17'], []),

          -- A05 Struktur & Exit
          IF(b.supervisor_nik IS NOT NULL AND b.supervisor_nik = b.personnel_number AND UPPER(TRIM(COALESCE(b.c_level, 'NO'))) NOT IN ('Y', 'YES'), ['R18'], []),
          IF(b.supervisor_nik IS NOT NULL AND TRIM(b.supervisor_nik) NOT IN ('', '-', '0', '00000000', 'NULL', 'null') AND a_sup.personnel_number IS NULL, ['R19'], []),
          IF(b.supervisor_nik IS NULL OR TRIM(b.supervisor_nik) IN ('', '-', '0', '00000000', 'NULL', 'null'), ['R20'], []),
          IF(
            (ex.personnel_number IS NOT NULL AND (b.hiring_date IS NULL OR COALESCE(ex.exit_lwd, ex.exit_action_date) IS NULL OR b.hiring_date <= COALESCE(ex.exit_lwd, ex.exit_action_date)))
            OR (b.last_working_date IS NOT NULL AND b.last_working_date < b.snap_date),
            ['R27'], []
          ),

          -- A06 Field Kosong & Validasi
          IF(b.gender IS NULL OR TRIM(b.gender) IN ('', '-', 'NULL', 'null'), ['R21'], []),
          IF(b.layer IS NULL OR TRIM(b.layer) IN ('', '-', 'NULL', 'null'), ['R22'], []),
          IF(b.ps_level IS NULL OR TRIM(b.ps_level) IN ('', '-', 'NULL', 'null'), ['R23'], []),
          IF(b.position_name IS NULL OR TRIM(b.position_name) IN ('', '-', 'NULL', 'null'), ['R24'], []),
          IF(b.office_email IS NULL OR TRIM(b.office_email) IN ('', '-', 'NULL', 'null') OR STRPOS(b.office_email, '@') = 0, ['R25'], []),
          IF(b.data_source IS NULL OR TRIM(b.data_source) IN ('', '-', 'NULL', 'null'), ['R26'], []),
          IF(b.ps_level IS NOT NULL AND b.ps_level_alignment IS NOT NULL AND LOWER(TRIM(b.ps_level)) != LOWER(TRIM(b.ps_level_alignment)), ['R28'], []),
          IF((b.c_level IS NOT NULL AND UPPER(TRIM(b.c_level)) NOT IN ('Y', 'N', 'YES', 'NO', ''))
             OR (b.critical_position IS NOT NULL AND UPPER(TRIM(b.critical_position)) NOT IN ('Y', 'N', 'YES', 'NO', '')), ['R29'], []),
          IF(b.nationality IS NULL OR TRIM(b.nationality) IN ('', '-', 'NULL', 'null'), ['R30'], [])
        ) AS rules
      FROM base b
      LEFT JOIN active_niks a_sup ON b.supervisor_nik = a_sup.personnel_number
      LEFT JOIN exit_niks ex ON b.personnel_number = ex.personnel_number
    ),
    dedup_unnested AS (
      SELECT
        rule_id,
        f.* EXCEPT(rules)
      FROM flagged f, UNNEST(f.rules) AS rule_id
      QUALIFY ROW_NUMBER() OVER (PARTITION BY rule_id, f.nik ORDER BY f.name) = 1
    )
    SELECT
      rule_id,
      COUNT(*) AS unique_nik_count,
      ARRAY_AGG(
        STRUCT(
          nik, name, company_code, company, pillar, hrbp_name, source,
          CAST(work_contract AS STRING) AS work_contract,
          CAST(end_of_contract AS STRING) AS end_of_contract,
          CAST(join_date AS STRING) AS join_date,
          CAST(hiring_date AS STRING) AS hiring_date,
          CAST(date_of_birth AS STRING) AS date_of_birth,
          CAST(supervisor_nik AS STRING) AS supervisor_nik,
          CAST(office_email AS STRING) AS office_email,
          CAST(layer AS STRING) AS layer,
          CAST(ps_level AS STRING) AS ps_level,
          CAST(position_name AS STRING) AS position_name,
          CAST(nationality AS STRING) AS nationality,
          CAST(c_level AS STRING) AS c_level,
          CAST(critical_position AS STRING) AS critical_position,
          CAST(ps_level_alignment AS STRING) AS ps_level_alignment,
          CAST(layer_alignment AS STRING) AS layer_alignment,
          CAST(exit_lwd AS STRING) AS exit_lwd,
          CAST(exit_type AS STRING) AS exit_type,
          CAST(exit_reason AS STRING) AS exit_reason
        )
        ORDER BY company, name
      ) AS sample_employees
    FROM dedup_unnested
    GROUP BY rule_id
  `;
}

app.get('/api/anomalies', async (req, res) => {
  try {
    const now = Date.now();
    if (bqCache.data && (now - bqCache.timestamp < bqCache.ttlMs) && !req.query.force) {
      return res.json(bqCache.data);
    }

    const fullTableId = `${BQ_PROJECT_ID}.${BQ_DATASET}.${BQ_TABLE}`;
    const fullExitTableId = `${BQ_PROJECT_ID}.${BQ_EXIT_DATASET}.${BQ_EXIT_TABLE}`;
    const bigquery = new BigQuery({ projectId: BQ_PROJECT_ID });
    const query = buildBqAnomalyQuery(fullTableId, fullExitTableId);

    console.log(`[BigQuery] Executing live 28-rule anomaly scan on ${fullTableId}...`);
    const [[rows], resolveSmPic] = await Promise.all([
      bigquery.query({ query, location: process.env.BQ_LOCATION || undefined }),
      loadSmPicLookup()
    ]);

    const ruleCounts = {};
    const employees = [];
    const topKeys = new Set(['nik', 'name', 'company_code', 'company', 'pillar', 'hrbp_name', 'source']);

    rows.forEach((r) => {
      ruleCounts[r.rule_id] = Number(r.unique_nik_count || 0);
      if (Array.isArray(r.sample_employees)) {
        r.sample_employees.forEach((emp) => {
          const compactRaw = {};
          for (const [k, v] of Object.entries(emp)) {
            if (v !== null && v !== undefined && v !== '' && !topKeys.has(k)) {
              compactRaw[k] = v;
            }
          }
          const resolvedPic = resolveSmPic(emp.company_code, emp.company);
          employees.push({
            ruleId: r.rule_id,
            nik: emp.nik,
            name: emp.name,
            companyCode: emp.company_code || '',
            company: emp.company,
            pillar: emp.pillar,
            smPic: resolvedPic,
            source: emp.source,
            raw: compactRaw
          });
        });
      }
    });

    const payload = {
      status: 'live',
      source: 'bigquery-live',
      table: fullTableId,
      cachedAt: new Date(now).toISOString(),
      ruleCounts,
      employees
    };

    bqCache.data = payload;
    bqCache.timestamp = now;
    res.json(payload);
  } catch (err) {
    console.warn('[BigQuery Fallback] Using baseline snapshot because:', err.message);
    res.json({
      status: 'fallback',
      source: 'bigquery-snapshot',
      table: `${BQ_PROJECT_ID}.${BQ_DATASET}.${BQ_TABLE}`,
      error: err.message
    });
  }
});

// -------------------------------------------------------------
// Serve Static Frontend Assets
// -------------------------------------------------------------
app.use(express.static(__dirname));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(` Contract Evaluation Monitor Server listening on ${PORT}`);
  console.log(` Target Spreadsheet: ${SPREADSHEET_ID}`);
  console.log(`====================================================`);
});
