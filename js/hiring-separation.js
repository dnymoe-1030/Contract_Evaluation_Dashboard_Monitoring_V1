/**
 * Service Management Portal — Hiring, Separation & Movement Modules
 * Orchestrates rendering, chart updates, interactive filters, and drilldowns
 */

(function () {
  'use strict';

  var MONTH_ORDER = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  function sortMonthKeys(keys) {
    return keys.slice().sort(function (a, b) {
      var na = parseInt(String(a), 10);
      var nb = parseInt(String(b), 10);
      if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
      var ia = MONTH_ORDER.indexOf(String(a || '').toLowerCase().replace(/^\d+\.\s*/, '').slice(0, 3));
      var ib = MONTH_ORDER.indexOf(String(b || '').toLowerCase().replace(/^\d+\.\s*/, '').slice(0, 3));
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return String(a).localeCompare(String(b));
    });
  }

  function shortLabel(str, maxLen) {
    str = String(str || 'Unassigned');
    return str.length <= maxLen ? str : str.slice(0, maxLen - 1) + '…';
  }

  function topEntries(counts, limit) {
    return Object.keys(counts)
      .map(function (k) { return [k, counts[k]]; })
      .sort(function (a, b) { return b[1] - a[1]; })
      .slice(0, limit || 10);
  }

  // -------------------------------------------------------------
  // 1. Hiring Application Engine (6 KPI Tiles + 4 Charts)
  // -------------------------------------------------------------
  window.HiringApp = (function () {
    var hiringData = [];
    var filteredData = [];
    var charts = {};

    var kpiRow = null, tableBody = null, statsEl = null;
    var fSearch = null, fDateFrom = null, fDateTo = null, fMonth = null;
    var fCompany = null, fActionType = null, fSla = null, fManage = null, fReset = null;

    function getEl(id) { return document.getElementById(id); }

    function isSm(r) {
      return String(r.manageBy || '').trim().toUpperCase() === 'SM';
    }

    function hasValidNik(r) {
      if (typeof r.hasNik === 'boolean') return r.hasNik;
      var idStr = String(r.nik || r.id || '').trim();
      return Boolean(idStr && idStr !== '-' && !/^H-\d+$/.test(idStr));
    }

    function init() {
      kpiRow = getEl('hiringKpiRow');
      tableBody = getEl('hiringBody');
      statsEl = getEl('hiringStats');

      fSearch = getEl('hSearch');
      fDateFrom = getEl('hDateFrom');
      fDateTo = getEl('hDateTo');
      fMonth = getEl('hMonth');
      fCompany = getEl('hCompany');
      fActionType = getEl('hActionType');
      fSla = getEl('hSla');
      fManage = getEl('hManage');
      fReset = getEl('hReset');

      if (kpiRow && !kpiRow._drillBound) {
        kpiRow.addEventListener('click', function (e) {
          var card = e.target.closest('.kpi');
          if (!card) return;
          openKpiDrill(card.getAttribute('data-kpi'));
        });
        kpiRow._drillBound = true;
      }

      if (hiringData.length > 0) {
        applyFilters();
        return;
      }

      if (statsEl) statsEl.innerHTML = '<span style="color:var(--accent);">⏳ Loading live hiring data...</span>';

      fetch('/api/data?module=hiring')
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (data) {
          hiringData = data.records || [];
          populateDropdowns();
          setupListeners();
          applyFilters();
        })
        .catch(function (err) {
          console.warn('Hiring API fetch failed, checking snapshot fallback:', err.message);
          if (window.SNAPSHOT_HIRING && Array.isArray(window.SNAPSHOT_HIRING.records)) {
            hiringData = window.SNAPSHOT_HIRING.records;
            populateDropdowns();
            setupListeners();
            applyFilters();
          } else {
            if (statsEl) statsEl.innerHTML = '<span style="color:var(--critical);">❌ Failed to load hiring data: ' + err.message + '</span>';
          }
        });
    }

    function populateDropdowns() {
      function unique(arr, prop) {
        var s = {};
        arr.forEach(function (r) { if (r[prop]) s[r[prop]] = true; });
        return Object.keys(s).sort();
      }

      if (fMonth) {
        fMonth.innerHTML = '<option value="">All Months</option>';
        sortMonthKeys(unique(hiringData, 'month')).forEach(function (m) {
          var opt = document.createElement('option'); opt.value = m; opt.textContent = m; fMonth.appendChild(opt);
        });
      }
      if (fCompany) {
        fCompany.innerHTML = '<option value="">All Companies</option>';
        unique(hiringData, 'companyName').forEach(function (c) {
          var opt = document.createElement('option'); opt.value = c; opt.textContent = c; fCompany.appendChild(opt);
        });
      }
      if (fActionType) {
        fActionType.innerHTML = '<option value="">All Action Types</option>';
        unique(hiringData, 'actionType').forEach(function (a) {
          var opt = document.createElement('option'); opt.value = a; opt.textContent = a; fActionType.appendChild(opt);
        });
      }
    }

    function setupListeners() {
      [fMonth, fCompany, fActionType, fSla, fManage, fDateFrom, fDateTo].forEach(function (el) {
        if (el) el.addEventListener('change', applyFilters);
      });
      if (fSearch) fSearch.addEventListener('input', applyFilters);
      if (fReset) {
        fReset.addEventListener('click', function () {
          [fSearch, fDateFrom, fDateTo, fMonth, fCompany, fActionType, fSla, fManage].forEach(function (el) {
            if (el) el.value = '';
          });
          applyFilters();
        });
      }
    }

    function applyFilters() {
      var q = fSearch ? fSearch.value.trim().toLowerCase() : '';
      var dFrom = fDateFrom ? fDateFrom.value : '';
      var dTo = fDateTo ? fDateTo.value : '';
      var m = fMonth ? fMonth.value : '';
      var c = fCompany ? fCompany.value : '';
      var a = fActionType ? fActionType.value : '';
      var s = fSla ? fSla.value : '';
      var mg = fManage ? fManage.value : '';

      filteredData = hiringData.filter(function (r) {
        if (dFrom && (!r.effectiveDate || r.effectiveDate < dFrom)) return false;
        if (dTo && (!r.effectiveDate || r.effectiveDate > dTo)) return false;
        if (q && (String(r.name || '').toLowerCase().indexOf(q) === -1 && String(r.id || '').toLowerCase().indexOf(q) === -1 && String(r.positionName || '').toLowerCase().indexOf(q) === -1)) return false;
        if (m && r.month !== m) return false;
        if (c && r.companyName !== c) return false;
        if (a && r.actionType !== a) return false;
        if (s && r.sla !== s) return false;
        if (mg && r.manageBy !== mg) return false;
        return true;
      });

      if (statsEl) statsEl.innerHTML = 'Showing <b>' + filteredData.length + '</b> of ' + hiringData.length + ' new hires';

      renderKpis();
      renderCharts();
      renderTable();
    }

    function openKpiDrill(kpi) {
      var smRecs = filteredData.filter(isSm);
      var title = '';
      var recs = [];
      if (kpi === 'all') {
        title = 'Total New Hire (Filtered)';
        recs = filteredData;
      } else if (kpi === 'smDirect') {
        title = 'Hiring — Managed By SM';
        recs = smRecs;
      } else if (kpi === 'completed') {
        title = 'Hiring (SM) — Completed (NIK Not Empty)';
        recs = smRecs.filter(hasValidNik);
      } else if (kpi === 'actionHiring') {
        title = 'Hiring (SM) — Action Type: Hiring';
        recs = smRecs.filter(function (r) { return String(r.actionType || '').trim().toLowerCase() === 'hiring'; });
      } else if (kpi === 'actionRehire') {
        title = 'Hiring (SM) — Action Type: Rehire';
        recs = smRecs.filter(function (r) { return String(r.actionType || '').trim().toLowerCase().indexOf('rehire') !== -1; });
      } else if (kpi === 'withinSla') {
        title = 'Hiring (SM) — Within SLA';
        recs = smRecs.filter(function (r) { return r.sla === 'Within SLA'; });
      }
      if (window.SMApp && typeof window.SMApp.openDrill === 'function') {
        window.SMApp.openDrill(title, recs, 'hiring');
      }
    }

    function renderKpis() {
      if (!kpiRow) return;
      var total = filteredData.length;
      var smRecs = filteredData.filter(isSm);
      var smCount = smRecs.length;
      var completedCount = smRecs.filter(hasValidNik).length;
      var hiringTypeCount = smRecs.filter(function (r) { return String(r.actionType || '').trim().toLowerCase() === 'hiring'; }).length;
      var rehireTypeCount = smRecs.filter(function (r) { return String(r.actionType || '').trim().toLowerCase().indexOf('rehire') !== -1; }).length;
      var withinSla = smRecs.filter(function (r) { return r.sla === 'Within SLA'; }).length;
      var slaRate = smCount > 0 ? Math.round((withinSla / smCount) * 100) : 0;

      kpiRow.innerHTML = '' +
        '<div class="kpi" data-kpi="all" title="Click to view all new hires" style="--kpi-c:var(--accent); --kpi-bg:var(--accent-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">Total New Hire</div><div class="kpi-icon">👥</div></div>' +
          '<div class="kpi-value">' + total + '</div>' +
          '<div class="kpi-sub">All records &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="smDirect" title="Click to view Managed By SM" style="--kpi-c:var(--seq-2); --kpi-bg:var(--accent-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">Managed By SM</div><div class="kpi-icon">🛡️</div></div>' +
          '<div class="kpi-value">' + smCount + '</div>' +
          '<div class="kpi-sub">SM handled &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="completed" title="Click to view Completed (NIK not empty, SM only)" style="--kpi-c:var(--good); --kpi-bg:var(--good-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">Completed</div><div class="kpi-icon">✅</div></div>' +
          '<div class="kpi-value">' + completedCount + '</div>' +
          '<div class="kpi-sub">NIK filled (SM) &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="actionHiring" title="Click to view Action Type: Hiring (SM only)" style="--kpi-c:#6366f1; --kpi-bg:rgba(99,102,241,0.12);">' +
          '<div class="kpi-top"><div class="kpi-label"># of Hiring</div><div class="kpi-icon">🆕</div></div>' +
          '<div class="kpi-value">' + hiringTypeCount + '</div>' +
          '<div class="kpi-sub">Action Type (SM) &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="actionRehire" title="Click to view Action Type: Rehire (SM only)" style="--kpi-c:var(--warning); --kpi-bg:var(--warning-soft);">' +
          '<div class="kpi-top"><div class="kpi-label"># of Rehiring</div><div class="kpi-icon">🔄</div></div>' +
          '<div class="kpi-value">' + rehireTypeCount + '</div>' +
          '<div class="kpi-sub">Action Type (SM) &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="withinSla" title="Click to view Within SLA cases (SM only)" style="--kpi-c:var(--good); --kpi-bg:var(--good-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">SLA Compliance</div><div class="kpi-icon">⚡</div></div>' +
          '<div class="kpi-value">' + slaRate + '%</div>' +
          '<div class="kpi-sub">' + withinSla + ' of ' + smCount + ' SM &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>';
    }

    function renderCharts() {
      if (typeof Chart === 'undefined') return;
      var openDrill = (window.SMApp && window.SMApp.openDrill) ? window.SMApp.openDrill : function () {};

      // 1. Hiring Volume by Month
      var monthCounts = {};
      filteredData.forEach(function (r) {
        var m = r.month || 'Other';
        monthCounts[m] = (monthCounts[m] || 0) + 1;
      });
      var mLabels = sortMonthKeys(Object.keys(monthCounts));
      var mValues = mLabels.map(function (k) { return monthCounts[k]; });

      var ctxM = getEl('chartHiringMonth');
      if (ctxM) {
        if (charts.month) charts.month.destroy();
        charts.month = new Chart(ctxM, {
          type: 'bar',
          data: {
            labels: mLabels,
            datasets: [{ label: 'New Hires', data: mValues, backgroundColor: '#3b82f6', borderRadius: 6 }]
          },
          options: {
            responsive: true, maintainAspectRatio: false,
            layout: { padding: { top: 22 } },
            plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
            onClick: function (evt, els) {
              if (!els.length) return;
              var m = mLabels[els[0].index];
              openDrill('Hiring · Month ' + m, filteredData.filter(function (r) { return (r.month || 'Other') === m; }), 'hiring');
            }
          }
        });
      }

      // 2. Top 10 Hiring Volume by Company
      var compCounts = {};
      filteredData.forEach(function (r) {
        var comp = r.companyName || 'Unassigned';
        compCounts[comp] = (compCounts[comp] || 0) + 1;
      });
      var topComp = topEntries(compCounts, 10);

      var ctxTC = getEl('chartHiringTopCompany');
      if (ctxTC) {
        if (charts.topCompany) charts.topCompany.destroy();
        charts.topCompany = new Chart(ctxTC, {
          type: 'bar',
          data: {
            labels: topComp.map(function (e) { return shortLabel(e[0], 26); }),
            datasets: [{ label: 'New Hires', data: topComp.map(function (e) { return e[1]; }), backgroundColor: '#0ea5e9', borderRadius: 6 }]
          },
          options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            layout: { padding: { right: 36 } },
            plugins: { legend: { display: false } },
            scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
            onClick: function (evt, els) {
              if (!els.length) return;
              var comp = topComp[els[0].index][0];
              openDrill('Hiring · ' + comp, filteredData.filter(function (r) { return (r.companyName || 'Unassigned') === comp; }), 'hiring');
            }
          }
        });
      }

      // 3. Uncompleted Hiring by Company (SM & NIK empty)
      var uncompRecs = filteredData.filter(function (r) { return isSm(r) && !hasValidNik(r); });
      var uncompCounts = {};
      uncompRecs.forEach(function (r) {
        var comp = r.companyName || 'Unassigned';
        uncompCounts[comp] = (uncompCounts[comp] || 0) + 1;
      });
      var uncompEntries = topEntries(uncompCounts, 10);

      var ctxU = getEl('chartHiringUncompleted');
      if (ctxU) {
        if (charts.uncompleted) charts.uncompleted.destroy();
        charts.uncompleted = new Chart(ctxU, {
          type: 'bar',
          data: {
            labels: uncompEntries.length ? uncompEntries.map(function (e) { return shortLabel(e[0], 26); }) : ['No Uncompleted'],
            datasets: [{ label: 'Uncompleted', data: uncompEntries.length ? uncompEntries.map(function (e) { return e[1]; }) : [0], backgroundColor: '#f59e0b', borderRadius: 6 }]
          },
          options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            layout: { padding: { right: 36 } },
            plugins: { legend: { display: false } },
            scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
            onClick: function (evt, els) {
              if (!els.length || !uncompEntries.length) return;
              var comp = uncompEntries[els[0].index][0];
              openDrill('Uncompleted Hiring · ' + comp, uncompRecs.filter(function (r) { return (r.companyName || 'Unassigned') === comp; }), 'hiring');
            }
          }
        });
      }

      // 4. Reason for Action
      var reasonCounts = {};
      filteredData.forEach(function (r) {
        var re = r.reason || 'Unspecified';
        reasonCounts[re] = (reasonCounts[re] || 0) + 1;
      });
      var reasonEntries = topEntries(reasonCounts, 8);

      var ctxR = getEl('chartHiringReason');
      if (ctxR) {
        if (charts.reason) charts.reason.destroy();
        charts.reason = new Chart(ctxR, {
          type: 'bar',
          data: {
            labels: reasonEntries.map(function (e) { return shortLabel(e[0], 26); }),
            datasets: [{ label: 'Count', data: reasonEntries.map(function (e) { return e[1]; }), backgroundColor: '#8b5cf6', borderRadius: 6 }]
          },
          options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            layout: { padding: { right: 36 } },
            plugins: { legend: { display: false } },
            scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
            onClick: function (evt, els) {
              if (!els.length) return;
              var re = reasonEntries[els[0].index][0];
              openDrill('Hiring Reason · ' + re, filteredData.filter(function (r) { return (r.reason || 'Unspecified') === re; }), 'hiring');
            }
          }
        });
      }
    }

    function renderTable() {
      if (!tableBody) return;
      if (filteredData.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--text-muted);">No hiring records match active filters</td></tr>';
        return;
      }

      var html = '';
      filteredData.slice(0, 100).forEach(function (r) {
        var slaBadge = r.sla === 'Within SLA' ? '<span class="badge b-good">Within SLA</span>' : '<span class="badge b-critical">Over SLA</span>';
        var docPct = r.docs ? r.docs.percent : 0;
        var docColor = docPct === 100 ? 'var(--good)' : (docPct >= 50 ? 'var(--warning)' : 'var(--critical)');
        var nikText = hasValidNik(r) ? (r.nik || r.id) : '<span style="color:var(--warning);font-weight:700;">Empty</span>';

        html += '<tr>' +
          '<td>' + slaBadge + '</td>' +
          '<td><div class="cell-name">' + r.name + '</div><div class="cell-sub">NIK: ' + nikText + '</div></td>' +
          '<td>' + r.companyName + '<div class="cell-sub">' + (r.companyCode || '') + '</div></td>' +
          '<td>' + r.positionName + '</td>' +
          '<td class="mono">' + (r.effectiveDate || '—') + '</td>' +
          '<td>' + r.actionType + '<div class="cell-sub">' + r.reason + '</div></td>' +
          '<td><div style="font-weight:700;color:' + docColor + ';">' + docPct + '% (' + (r.docs ? r.docs.count : 0) + '/6)</div></td>' +
          '<td><span class="badge ' + (isSm(r) ? 'b-serious' : 'b-neutral') + '">' + r.manageBy + '</span></td>' +
        '</tr>';
      });

      tableBody.innerHTML = html;
    }

    return { init: init };
  })();

  // -------------------------------------------------------------
  // 2. Separation Application Engine (6 KPI Tiles + 4 Charts)
  // -------------------------------------------------------------
  window.SeparationApp = (function () {
    var separationData = [];
    var filteredData = [];
    var charts = {};

    var kpiRow = null, tableBody = null, statsEl = null;
    var fSearch = null, fDateFrom = null, fDateTo = null, fMonth = null;
    var fCompany = null, fOffboarding = null, fClearance = null, fDoc = null, fPic = null, fReset = null;

    function getEl(id) { return document.getElementById(id); }

    function isSm(r) {
      return String(r.offboardingStatus || '').trim().toLowerCase() !== 'non sm';
    }

    function isDocSent(r) {
      return String(r.documentStatus || '').trim().toLowerCase() === 'sent';
    }

    function isDocOnProgress(r) {
      return String(r.documentStatus || '').trim().toLowerCase() === 'on progress';
    }

    function isUrgentSm(r) {
      return isSm(r) && isDocOnProgress(r) && r.daysToDeadline !== null && r.daysToDeadline !== undefined && r.daysToDeadline < 7;
    }

    function isWithinSla(r) {
      return String(r.sla || '').trim().toLowerCase() === 'within sla';
    }

    function init() {
      kpiRow = getEl('separationKpiRow');
      tableBody = getEl('separationBody');
      statsEl = getEl('separationStats');

      fSearch = getEl('sSearch');
      fDateFrom = getEl('sDateFrom');
      fDateTo = getEl('sDateTo');
      fMonth = getEl('sMonth');
      fCompany = getEl('sCompany');
      fOffboarding = getEl('sOffboardingStatus');
      fClearance = getEl('sClearanceStatus');
      fDoc = getEl('sDocStatus');
      fPic = getEl('sPic');
      fReset = getEl('sReset');

      if (kpiRow && !kpiRow._drillBound) {
        kpiRow.addEventListener('click', function (e) {
          var card = e.target.closest('.kpi');
          if (!card) return;
          openKpiDrill(card.getAttribute('data-kpi'));
        });
        kpiRow._drillBound = true;
      }

      if (separationData.length > 0) {
        applyFilters();
        return;
      }

      if (statsEl) statsEl.innerHTML = '<span style="color:var(--accent);">⏳ Loading live separation data...</span>';

      fetch('/api/data?module=separation')
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (data) {
          separationData = data.records || [];
          populateDropdowns();
          setupListeners();
          applyFilters();
        })
        .catch(function (err) {
          console.warn('Separation API fetch failed, checking snapshot fallback:', err.message);
          if (window.SNAPSHOT_SEPARATION && Array.isArray(window.SNAPSHOT_SEPARATION.records)) {
            separationData = window.SNAPSHOT_SEPARATION.records;
            populateDropdowns();
            setupListeners();
            applyFilters();
          } else {
            if (statsEl) statsEl.innerHTML = '<span style="color:var(--critical);">❌ Failed to load separation data: ' + err.message + '</span>';
          }
        });
    }

    function populateDropdowns() {
      function unique(arr, prop) {
        var s = {};
        arr.forEach(function (r) { if (r[prop]) s[r[prop]] = true; });
        return Object.keys(s).sort();
      }

      if (fMonth) {
        fMonth.innerHTML = '<option value="">All Months</option>';
        sortMonthKeys(unique(separationData, 'month')).forEach(function (m) {
          var opt = document.createElement('option'); opt.value = m; opt.textContent = m; fMonth.appendChild(opt);
        });
      }
      if (fCompany) {
        fCompany.innerHTML = '<option value="">All Companies</option>';
        unique(separationData, 'companyName').forEach(function (c) {
          var opt = document.createElement('option'); opt.value = c; opt.textContent = c; fCompany.appendChild(opt);
        });
      }
      if (fOffboarding) {
        fOffboarding.innerHTML = '<option value="">All Offboarding Status</option>';
        unique(separationData, 'offboardingStatus').forEach(function (o) {
          var opt = document.createElement('option'); opt.value = o; opt.textContent = o; fOffboarding.appendChild(opt);
        });
      }
      if (fClearance) {
        fClearance.innerHTML = '<option value="">All Clearance Status</option>';
        unique(separationData, 'exitClearanceStatus').forEach(function (cl) {
          var opt = document.createElement('option'); opt.value = cl; opt.textContent = cl; fClearance.appendChild(opt);
        });
      }
      if (fDoc) {
        fDoc.innerHTML = '<option value="">All Document Status</option>';
        unique(separationData, 'documentStatus').forEach(function (d) {
          var opt = document.createElement('option'); opt.value = d; opt.textContent = d; fDoc.appendChild(opt);
        });
      }
      if (fPic) {
        fPic.innerHTML = '<option value="">All SM PIC</option>';
        unique(separationData, 'smPic').forEach(function (p) {
          var opt = document.createElement('option'); opt.value = p; opt.textContent = p; fPic.appendChild(opt);
        });
      }
    }

    function setupListeners() {
      [fMonth, fCompany, fOffboarding, fClearance, fDoc, fPic, fDateFrom, fDateTo].forEach(function (el) {
        if (el) el.addEventListener('change', applyFilters);
      });
      if (fSearch) fSearch.addEventListener('input', applyFilters);
      if (fReset) {
        fReset.addEventListener('click', function () {
          [fSearch, fDateFrom, fDateTo, fMonth, fCompany, fOffboarding, fClearance, fDoc, fPic].forEach(function (el) {
            if (el) el.value = '';
          });
          applyFilters();
        });
      }
    }

    function applyFilters() {
      var q = fSearch ? fSearch.value.trim().toLowerCase() : '';
      var dFrom = fDateFrom ? fDateFrom.value : '';
      var dTo = fDateTo ? fDateTo.value : '';
      var m = fMonth ? fMonth.value : '';
      var c = fCompany ? fCompany.value : '';
      var off = fOffboarding ? fOffboarding.value : '';
      var cl = fClearance ? fClearance.value : '';
      var doc = fDoc ? fDoc.value : '';
      var pic = fPic ? fPic.value : '';

      filteredData = separationData.filter(function (r) {
        if (dFrom && (!r.lastWorkingDate || r.lastWorkingDate < dFrom)) return false;
        if (dTo && (!r.lastWorkingDate || r.lastWorkingDate > dTo)) return false;
        if (q && (String(r.name || '').toLowerCase().indexOf(q) === -1 && String(r.id || '').toLowerCase().indexOf(q) === -1 && String(r.companyName || '').toLowerCase().indexOf(q) === -1)) return false;
        if (m && r.month !== m) return false;
        if (c && r.companyName !== c) return false;
        if (off && r.offboardingStatus !== off) return false;
        if (cl && r.exitClearanceStatus !== cl) return false;
        if (doc && r.documentStatus !== doc) return false;
        if (pic && r.smPic !== pic) return false;
        return true;
      });

      if (statsEl) statsEl.innerHTML = 'Showing <b>' + filteredData.length + '</b> of ' + separationData.length + ' offboardings';

      renderKpis();
      renderCharts();
      renderTable();
    }

    function openKpiDrill(kpi) {
      var smRecs = filteredData.filter(isSm);
      var title = '';
      var recs = [];
      if (kpi === 'all') {
        title = 'Total Separations (Filtered)';
        recs = filteredData;
      } else if (kpi === 'smDirect') {
        title = 'Separation — Managed By SM (Offboarding Status <> Non SM)';
        recs = smRecs;
      } else if (kpi === 'completed') {
        title = 'Separation (SM) — Completed (Document Status = Sent)';
        recs = smRecs.filter(isDocSent);
      } else if (kpi === 'onProgress') {
        title = 'Separation (SM) — On Progress (Document Status = On Progress)';
        recs = smRecs.filter(isDocOnProgress);
      } else if (kpi === 'urgent') {
        title = 'Separation (SM) — Urgent (On Progress & Deadline < 7 Days)';
        recs = smRecs.filter(isUrgentSm);
      } else if (kpi === 'slaCompliance') {
        title = 'Separation (SM) — Within SLA';
        recs = smRecs.filter(isWithinSla);
      }
      if (window.SMApp && typeof window.SMApp.openDrill === 'function') {
        window.SMApp.openDrill(title, recs, 'separation');
      }
    }

    function renderKpis() {
      if (!kpiRow) return;
      var total = filteredData.length;
      var smRecs = filteredData.filter(isSm);
      var smCount = smRecs.length;
      var completedCount = smRecs.filter(isDocSent).length;
      var onProgressCount = smRecs.filter(isDocOnProgress).length;
      var urgentCount = smRecs.filter(isUrgentSm).length;
      var withinSla = smRecs.filter(isWithinSla).length;
      var slaRate = smCount > 0 ? Math.round((withinSla / smCount) * 100) : 0;

      kpiRow.innerHTML = '' +
        '<div class="kpi" data-kpi="all" title="Click to view all separations" style="--kpi-c:var(--accent); --kpi-bg:var(--accent-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">Total Separations</div><div class="kpi-icon">🚪</div></div>' +
          '<div class="kpi-value">' + total + '</div>' +
          '<div class="kpi-sub">All cases &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="smDirect" title="Click to view Managed By SM" style="--kpi-c:var(--seq-2); --kpi-bg:var(--accent-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">Managed By SM</div><div class="kpi-icon">🛡️</div></div>' +
          '<div class="kpi-value">' + smCount + '</div>' +
          '<div class="kpi-sub">Status &lt;&gt; Non SM &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="completed" title="Click to view Completed (Doc Status = Sent, SM only)" style="--kpi-c:var(--good); --kpi-bg:var(--good-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">Completed</div><div class="kpi-icon">✅</div></div>' +
          '<div class="kpi-value">' + completedCount + '</div>' +
          '<div class="kpi-sub">Doc = Sent (SM) &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="onProgress" title="Click to view On Progress (SM only)" style="--kpi-c:var(--warning); --kpi-bg:var(--warning-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">On Progress</div><div class="kpi-icon">⏳</div></div>' +
          '<div class="kpi-value">' + onProgressCount + '</div>' +
          '<div class="kpi-sub">Doc = On Progress &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="urgent" title="Click to view Urgent (On Progress & Deadline < 7d, SM only)" style="--kpi-c:var(--critical); --kpi-bg:var(--critical-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">Urgent</div><div class="kpi-icon">⚠️</div></div>' +
          '<div class="kpi-value">' + urgentCount + '</div>' +
          '<div class="kpi-sub">Deadline &lt; 7d (SM) &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="slaCompliance" title="Click to view Within SLA (SM only)" style="--kpi-c:var(--good); --kpi-bg:var(--good-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">SLA Compliance</div><div class="kpi-icon">⚡</div></div>' +
          '<div class="kpi-value">' + slaRate + '%</div>' +
          '<div class="kpi-sub">' + withinSla + ' of ' + smCount + ' SM &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>';
    }

    function renderCharts() {
      if (typeof Chart === 'undefined') return;
      var openDrill = (window.SMApp && window.SMApp.openDrill) ? window.SMApp.openDrill : function () {};

      // 1. Separation Volume by Month
      var monthCounts = {};
      filteredData.forEach(function (r) {
        var m = r.month || 'Other';
        monthCounts[m] = (monthCounts[m] || 0) + 1;
      });
      var mLabels = sortMonthKeys(Object.keys(monthCounts));

      var ctxM = getEl('chartSepMonth');
      if (ctxM) {
        if (charts.month) charts.month.destroy();
        charts.month = new Chart(ctxM, {
          type: 'bar',
          data: {
            labels: mLabels,
            datasets: [{ label: 'Offboarding Count', data: mLabels.map(function (k) { return monthCounts[k]; }), backgroundColor: '#e11d48', borderRadius: 6 }]
          },
          options: {
            responsive: true, maintainAspectRatio: false,
            layout: { padding: { top: 22 } },
            plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
            onClick: function (evt, els) {
              if (!els.length) return;
              var m = mLabels[els[0].index];
              openDrill('Separation · Month ' + m, filteredData.filter(function (r) { return (r.month || 'Other') === m; }), 'separation');
            }
          }
        });
      }

      // 2. Top 10 Separation Volume by Company
      var compCounts = {};
      filteredData.forEach(function (r) {
        var comp = r.companyName || 'Unassigned';
        compCounts[comp] = (compCounts[comp] || 0) + 1;
      });
      var topComp = topEntries(compCounts, 10);

      var ctxTC = getEl('chartSepTopCompany');
      if (ctxTC) {
        if (charts.topCompany) charts.topCompany.destroy();
        charts.topCompany = new Chart(ctxTC, {
          type: 'bar',
          data: {
            labels: topComp.map(function (e) { return shortLabel(e[0], 26); }),
            datasets: [{ label: 'Separations', data: topComp.map(function (e) { return e[1]; }), backgroundColor: '#0ea5e9', borderRadius: 6 }]
          },
          options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            layout: { padding: { right: 36 } },
            plugins: { legend: { display: false } },
            scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
            onClick: function (evt, els) {
              if (!els.length) return;
              var comp = topComp[els[0].index][0];
              openDrill('Separation · ' + comp, filteredData.filter(function (r) { return (r.companyName || 'Unassigned') === comp; }), 'separation');
            }
          }
        });
      }

      // 3. Uncompleted Separation by Company (SM & Document Status != Sent)
      var uncompRecs = filteredData.filter(function (r) { return isSm(r) && !isDocSent(r); });
      var uncompCounts = {};
      uncompRecs.forEach(function (r) {
        var comp = r.companyName || 'Unassigned';
        uncompCounts[comp] = (uncompCounts[comp] || 0) + 1;
      });
      var uncompEntries = topEntries(uncompCounts, 10);

      var ctxU = getEl('chartSepUncompleted');
      if (ctxU) {
        if (charts.uncompleted) charts.uncompleted.destroy();
        charts.uncompleted = new Chart(ctxU, {
          type: 'bar',
          data: {
            labels: uncompEntries.length ? uncompEntries.map(function (e) { return shortLabel(e[0], 26); }) : ['No Uncompleted'],
            datasets: [{ label: 'Uncompleted', data: uncompEntries.length ? uncompEntries.map(function (e) { return e[1]; }) : [0], backgroundColor: '#f59e0b', borderRadius: 6 }]
          },
          options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            layout: { padding: { right: 36 } },
            plugins: { legend: { display: false } },
            scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
            onClick: function (evt, els) {
              if (!els.length || !uncompEntries.length) return;
              var comp = uncompEntries[els[0].index][0];
              openDrill('Uncompleted Separation · ' + comp, uncompRecs.filter(function (r) { return (r.companyName || 'Unassigned') === comp; }), 'separation');
            }
          }
        });
      }

      // 4. Offboarding Status Funnel
      var statusCounts = {};
      filteredData.forEach(function (r) {
        var s = r.offboardingStatus || 'Other';
        statusCounts[s] = (statusCounts[s] || 0) + 1;
      });
      var statusEntries = topEntries(statusCounts, 10);

      var ctxS = getEl('chartSepStatus');
      if (ctxS) {
        if (charts.status) charts.status.destroy();
        charts.status = new Chart(ctxS, {
          type: 'bar',
          data: {
            labels: statusEntries.map(function (e) { return e[0]; }),
            datasets: [{ label: 'Cases', data: statusEntries.map(function (e) { return e[1]; }), backgroundColor: '#f97316', borderRadius: 6 }]
          },
          options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            layout: { padding: { right: 36 } },
            plugins: { legend: { display: false } },
            scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
            onClick: function (evt, els) {
              if (!els.length) return;
              var st = statusEntries[els[0].index][0];
              openDrill('Offboarding Status · ' + st, filteredData.filter(function (r) { return (r.offboardingStatus || 'Other') === st; }), 'separation');
            }
          }
        });
      }
    }

    function renderTable() {
      if (!tableBody) return;
      if (filteredData.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:24px;color:var(--text-muted);">No separation records match active filters</td></tr>';
        return;
      }

      var html = '';
      filteredData.slice(0, 100).forEach(function (r) {
        var priBadge = r.priority === 'URGENT' ? '<span class="badge b-critical">URGENT</span>' :
                      (r.priority === 'HIGH' ? '<span class="badge b-serious">HIGH</span>' : '<span class="badge b-warning">' + (r.priority || 'MEDIUM') + '</span>');

        html += '<tr>' +
          '<td>' + priBadge + '</td>' +
          '<td><div class="cell-name">' + r.name + '</div><div class="cell-sub">No: ' + (r.id || '—') + '</div></td>' +
          '<td>' + r.companyName + '</td>' +
          '<td class="mono">' + (r.lastWorkingDate || '—') + '</td>' +
          '<td class="mono">' + (r.deadline || '—') + '</td>' +
          '<td><span class="badge b-neutral">' + r.offboardingStatus + '</span></td>' +
          '<td>' + r.exitClearanceStatus + '</td>' +
          '<td>' + r.documentStatus + '</td>' +
          '<td><b>' + r.smPic + '</b></td>' +
        '</tr>';
      });

      tableBody.innerHTML = html;
    }

    return { init: init };
  })();

  // -------------------------------------------------------------
  // 3. Movement Application Engine (6 KPI Tiles + 4 Charts)
  // -------------------------------------------------------------
  window.MovementApp = (function () {
    var movementData = [];
    var filteredData = [];
    var charts = {};

    var kpiRow = null, tableBody = null, statsEl = null;
    var fSearch = null, fDateFrom = null, fDateTo = null, fMonth = null;
    var fCompany = null, fAction = null, fCategory = null, fPic = null, fReset = null;

    function getEl(id) { return document.getElementById(id); }

    function todayIso() {
      return new Date().toISOString().slice(0, 10);
    }

    function isUrgent(r) {
      return !r.isCompleted && r.daysToEffective !== null && r.daysToEffective !== undefined && r.daysToEffective < 7;
    }

    function isOverdue(r) {
      // As-is per slide 11: Effective Date > Today (for uncompleted cases)
      return !r.isCompleted && Boolean(r.effectiveDate && r.effectiveDate > todayIso());
    }

    function init() {
      kpiRow = getEl('movementKpiRow');
      tableBody = getEl('movementBody');
      statsEl = getEl('movementStats');

      fSearch = getEl('mSearch');
      fDateFrom = getEl('mDateFrom');
      fDateTo = getEl('mDateTo');
      fMonth = getEl('mMonth');
      fCompany = getEl('mCompany');
      fAction = getEl('mAction');
      fCategory = getEl('mCategory');
      fPic = getEl('mPic');
      fReset = getEl('mReset');

      if (kpiRow && !kpiRow._drillBound) {
        kpiRow.addEventListener('click', function (e) {
          var card = e.target.closest('.kpi');
          if (!card) return;
          openKpiDrill(card.getAttribute('data-kpi'));
        });
        kpiRow._drillBound = true;
      }

      if (movementData.length > 0) {
        applyFilters();
        return;
      }

      if (statsEl) statsEl.innerHTML = '<span style="color:var(--accent);">⏳ Loading live movement data...</span>';

      fetch('/api/data?module=movement')
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (data) {
          movementData = data.records || [];
          populateDropdowns();
          setupListeners();
          applyFilters();
        })
        .catch(function (err) {
          console.warn('Movement API fetch failed, checking snapshot fallback:', err.message);
          if (window.SNAPSHOT_MOVEMENT && Array.isArray(window.SNAPSHOT_MOVEMENT.records)) {
            movementData = window.SNAPSHOT_MOVEMENT.records;
            populateDropdowns();
            setupListeners();
            applyFilters();
          } else {
            if (statsEl) statsEl.innerHTML = '<span style="color:var(--critical);">❌ Failed to load movement data: ' + err.message + '</span>';
          }
        });
    }

    function populateDropdowns() {
      function unique(arr, prop) {
        var s = {};
        arr.forEach(function (r) { if (r[prop]) s[r[prop]] = true; });
        return Object.keys(s).sort();
      }

      if (fMonth) {
        fMonth.innerHTML = '<option value="">All Months</option>';
        sortMonthKeys(unique(movementData, 'month')).forEach(function (m) {
          var opt = document.createElement('option'); opt.value = m; opt.textContent = m; fMonth.appendChild(opt);
        });
      }
      if (fCompany) {
        fCompany.innerHTML = '<option value="">All Companies</option>';
        unique(movementData, 'companyName').forEach(function (c) {
          var opt = document.createElement('option'); opt.value = c; opt.textContent = c; fCompany.appendChild(opt);
        });
      }
      if (fAction) {
        fAction.innerHTML = '<option value="">All Actions</option>';
        unique(movementData, 'action').forEach(function (a) {
          var opt = document.createElement('option'); opt.value = a; opt.textContent = a; fAction.appendChild(opt);
        });
      }
      if (fCategory) {
        fCategory.innerHTML = '<option value="">All Categories</option>';
        unique(movementData, 'movementCategory').forEach(function (cat) {
          var opt = document.createElement('option'); opt.value = cat; opt.textContent = cat; fCategory.appendChild(opt);
        });
      }
      if (fPic) {
        fPic.innerHTML = '<option value="">All SM PIC</option>';
        unique(movementData, 'smPic').forEach(function (p) {
          var opt = document.createElement('option'); opt.value = p; opt.textContent = p; fPic.appendChild(opt);
        });
      }
    }

    function setupListeners() {
      [fMonth, fCompany, fAction, fCategory, fPic, fDateFrom, fDateTo].forEach(function (el) {
        if (el) el.addEventListener('change', applyFilters);
      });
      if (fSearch) fSearch.addEventListener('input', applyFilters);
      if (fReset) {
        fReset.addEventListener('click', function () {
          [fSearch, fDateFrom, fDateTo, fMonth, fCompany, fAction, fCategory, fPic].forEach(function (el) {
            if (el) el.value = '';
          });
          applyFilters();
        });
      }
    }

    function applyFilters() {
      var q = fSearch ? fSearch.value.trim().toLowerCase() : '';
      var dFrom = fDateFrom ? fDateFrom.value : '';
      var dTo = fDateTo ? fDateTo.value : '';
      var m = fMonth ? fMonth.value : '';
      var c = fCompany ? fCompany.value : '';
      var act = fAction ? fAction.value : '';
      var cat = fCategory ? fCategory.value : '';
      var pic = fPic ? fPic.value : '';

      filteredData = movementData.filter(function (r) {
        if (dFrom && (!r.effectiveDate || r.effectiveDate < dFrom)) return false;
        if (dTo && (!r.effectiveDate || r.effectiveDate > dTo)) return false;
        if (q && (String(r.name || '').toLowerCase().indexOf(q) === -1 && String(r.id || '').toLowerCase().indexOf(q) === -1 && String(r.companyName || '').toLowerCase().indexOf(q) === -1)) return false;
        if (m && r.month !== m) return false;
        if (c && r.companyName !== c) return false;
        if (act && r.action !== act) return false;
        if (cat && r.movementCategory !== cat) return false;
        if (pic && r.smPic !== pic) return false;
        return true;
      });

      if (statsEl) statsEl.innerHTML = 'Showing <b>' + filteredData.length + '</b> of ' + movementData.length + ' movements';

      renderKpis();
      renderCharts();
      renderTable();
    }

    function openKpiDrill(kpi) {
      var title = '';
      var recs = [];
      if (kpi === 'all') {
        title = 'Total Movement (Filtered)';
        recs = filteredData;
      } else if (kpi === 'completed') {
        title = 'Movement — Completed (SAP Action Date Filled)';
        recs = filteredData.filter(function (r) { return r.isCompleted; });
      } else if (kpi === 'onProgress') {
        title = 'Movement — On Progress (SAP Action Date Not Filled)';
        recs = filteredData.filter(function (r) { return !r.isCompleted; });
      } else if (kpi === 'urgent') {
        title = 'Movement — Urgent (Effective Date < 7 Days)';
        recs = filteredData.filter(isUrgent);
      } else if (kpi === 'overdue') {
        title = 'Movement — Overdue (Effective Date > Today)';
        recs = filteredData.filter(isOverdue);
      } else if (kpi === 'slaCompliance') {
        title = 'Movement — Within SLA';
        recs = filteredData.filter(function (r) { return r.sla === 'Within SLA'; });
      }
      if (window.SMApp && typeof window.SMApp.openDrill === 'function') {
        window.SMApp.openDrill(title, recs, 'movement');
      }
    }

    function renderKpis() {
      if (!kpiRow) return;
      var total = filteredData.length;
      var completed = filteredData.filter(function (r) { return r.isCompleted; });
      var onProgressCount = total - completed.length;
      var urgentCount = filteredData.filter(isUrgent).length;
      var overdueCount = filteredData.filter(isOverdue).length;
      var withinSla = completed.filter(function (r) { return r.sla === 'Within SLA'; }).length;
      var slaRate = completed.length > 0 ? Math.round((withinSla / completed.length) * 100) : 0;

      kpiRow.innerHTML = '' +
        '<div class="kpi" data-kpi="all" title="Click to view all movements" style="--kpi-c:var(--accent); --kpi-bg:var(--accent-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">Total Movement</div><div class="kpi-icon">🔁</div></div>' +
          '<div class="kpi-value">' + total + '</div>' +
          '<div class="kpi-sub">All records &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="completed" title="Click to view Completed (SAP Action Date filled)" style="--kpi-c:var(--good); --kpi-bg:var(--good-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">Completed</div><div class="kpi-icon">✅</div></div>' +
          '<div class="kpi-value">' + completed.length + '</div>' +
          '<div class="kpi-sub">SAP Date filled &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="onProgress" title="Click to view On Progress (SAP Action Date empty)" style="--kpi-c:var(--warning); --kpi-bg:var(--warning-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">On Progress</div><div class="kpi-icon">⏳</div></div>' +
          '<div class="kpi-value">' + onProgressCount + '</div>' +
          '<div class="kpi-sub">SAP Date empty &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="urgent" title="Click to view Urgent (Effective Date < 7 days)" style="--kpi-c:var(--serious); --kpi-bg:var(--serious-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">Urgent</div><div class="kpi-icon">🔥</div></div>' +
          '<div class="kpi-value">' + urgentCount + '</div>' +
          '<div class="kpi-sub">Eff. Date &lt; 7d &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="overdue" title="Click to view Overdue (Effective Date > Today)" style="--kpi-c:var(--critical); --kpi-bg:var(--critical-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">Overdue</div><div class="kpi-icon">⚠️</div></div>' +
          '<div class="kpi-value">' + overdueCount + '</div>' +
          '<div class="kpi-sub">Eff. Date &gt; Today &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>' +
        '<div class="kpi" data-kpi="slaCompliance" title="Click to view Within SLA" style="--kpi-c:var(--good); --kpi-bg:var(--good-soft);">' +
          '<div class="kpi-top"><div class="kpi-label">SLA Compliance</div><div class="kpi-icon">⚡</div></div>' +
          '<div class="kpi-value">' + slaRate + '%</div>' +
          '<div class="kpi-sub">' + withinSla + ' of ' + completed.length + ' done &middot; <span style="text-decoration:underline;">View</span></div>' +
        '</div>';
    }

    function renderCharts() {
      if (typeof Chart === 'undefined') return;
      var openDrill = (window.SMApp && window.SMApp.openDrill) ? window.SMApp.openDrill : function () {};

      // 1. Movement Volume by Month
      var monthCounts = {};
      filteredData.forEach(function (r) {
        var m = r.month || 'Other';
        monthCounts[m] = (monthCounts[m] || 0) + 1;
      });
      var mLabels = sortMonthKeys(Object.keys(monthCounts));

      var ctxM = getEl('chartMovMonth');
      if (ctxM) {
        if (charts.month) charts.month.destroy();
        charts.month = new Chart(ctxM, {
          type: 'bar',
          data: {
            labels: mLabels,
            datasets: [{ label: 'Movements', data: mLabels.map(function (k) { return monthCounts[k]; }), backgroundColor: '#6366f1', borderRadius: 6 }]
          },
          options: {
            responsive: true, maintainAspectRatio: false,
            layout: { padding: { top: 22 } },
            plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
            onClick: function (evt, els) {
              if (!els.length) return;
              var m = mLabels[els[0].index];
              openDrill('Movement · Month ' + m, filteredData.filter(function (r) { return (r.month || 'Other') === m; }), 'movement');
            }
          }
        });
      }

      // 2. Top 10 Movement Volume by Company
      var compCounts = {};
      filteredData.forEach(function (r) {
        var comp = r.companyName || 'Unassigned';
        compCounts[comp] = (compCounts[comp] || 0) + 1;
      });
      var topComp = topEntries(compCounts, 10);

      var ctxTC = getEl('chartMovTopCompany');
      if (ctxTC) {
        if (charts.topCompany) charts.topCompany.destroy();
        charts.topCompany = new Chart(ctxTC, {
          type: 'bar',
          data: {
            labels: topComp.map(function (e) { return shortLabel(e[0], 26); }),
            datasets: [{ label: 'Movements', data: topComp.map(function (e) { return e[1]; }), backgroundColor: '#0ea5e9', borderRadius: 6 }]
          },
          options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            layout: { padding: { right: 36 } },
            plugins: { legend: { display: false } },
            scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
            onClick: function (evt, els) {
              if (!els.length) return;
              var comp = topComp[els[0].index][0];
              openDrill('Movement · ' + comp, filteredData.filter(function (r) { return (r.companyName || 'Unassigned') === comp; }), 'movement');
            }
          }
        });
      }

      // 3. Uncompleted Movement by Company (SAP Action Date empty)
      var uncompRecs = filteredData.filter(function (r) { return !r.isCompleted; });
      var uncompCounts = {};
      uncompRecs.forEach(function (r) {
        var comp = r.companyName || 'Unassigned';
        uncompCounts[comp] = (uncompCounts[comp] || 0) + 1;
      });
      var uncompEntries = topEntries(uncompCounts, 10);

      var ctxU = getEl('chartMovUncompleted');
      if (ctxU) {
        if (charts.uncompleted) charts.uncompleted.destroy();
        charts.uncompleted = new Chart(ctxU, {
          type: 'bar',
          data: {
            labels: uncompEntries.length ? uncompEntries.map(function (e) { return shortLabel(e[0], 26); }) : ['No Uncompleted'],
            datasets: [{ label: 'Uncompleted', data: uncompEntries.length ? uncompEntries.map(function (e) { return e[1]; }) : [0], backgroundColor: '#f59e0b', borderRadius: 6 }]
          },
          options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            layout: { padding: { right: 36 } },
            plugins: { legend: { display: false } },
            scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
            onClick: function (evt, els) {
              if (!els.length || !uncompEntries.length) return;
              var comp = uncompEntries[els[0].index][0];
              openDrill('Uncompleted Movement · ' + comp, uncompRecs.filter(function (r) { return (r.companyName || 'Unassigned') === comp; }), 'movement');
            }
          }
        });
      }

      // 4. Movement by Category
      var catCounts = {};
      filteredData.forEach(function (r) {
        var cat = r.movementCategory || 'Uncategorized';
        catCounts[cat] = (catCounts[cat] || 0) + 1;
      });
      var catEntries = topEntries(catCounts, 10);

      var ctxC = getEl('chartMovCategory');
      if (ctxC) {
        if (charts.category) charts.category.destroy();
        charts.category = new Chart(ctxC, {
          type: 'bar',
          data: {
            labels: catEntries.map(function (e) { return shortLabel(e[0], 26); }),
            datasets: [{ label: 'Count', data: catEntries.map(function (e) { return e[1]; }), backgroundColor: '#8b5cf6', borderRadius: 6 }]
          },
          options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            layout: { padding: { right: 36 } },
            plugins: { legend: { display: false } },
            scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
            onClick: function (evt, els) {
              if (!els.length) return;
              var cat = catEntries[els[0].index][0];
              openDrill('Movement Category · ' + cat, filteredData.filter(function (r) { return (r.movementCategory || 'Uncategorized') === cat; }), 'movement');
            }
          }
        });
      }
    }

    function renderTable() {
      if (!tableBody) return;
      if (filteredData.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--text-muted);">No movement records match active filters</td></tr>';
        return;
      }

      var html = '';
      filteredData.slice(0, 100).forEach(function (r) {
        var statusBadge = r.isCompleted ? '<span class="badge b-good">Completed</span>' : '<span class="badge b-warning">On Progress</span>';
        var slaBadge = r.sla === 'Within SLA' ? '<span class="badge b-good">Within SLA</span>' :
                      (r.sla === 'Over SLA' ? '<span class="badge b-critical">Over SLA</span>' : '<span class="badge b-neutral">On Progress</span>');

        html += '<tr>' +
          '<td>' + statusBadge + '</td>' +
          '<td><div class="cell-name">' + r.name + '</div><div class="cell-sub">NIK: ' + (r.id || '—') + '</div></td>' +
          '<td>' + r.action + '<div class="cell-sub">' + r.movementCategory + '</div></td>' +
          '<td>' + r.companyName + (r.companyBefore && r.companyBefore !== r.companyName ? '<div class="cell-sub">From: ' + r.companyBefore + '</div>' : '') + '</td>' +
          '<td class="mono">' + (r.effectiveDate || '—') + '</td>' +
          '<td class="mono">' + (r.sapActionDate || '—') + '</td>' +
          '<td>' + slaBadge + '</td>' +
          '<td><b>' + r.smPic + '</b></td>' +
        '</tr>';
      });

      tableBody.innerHTML = html;
    }

    return { init: init };
  })();
})();
