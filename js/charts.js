/**
 * Service Management Employee Activity Monitoring
 * Chart Renderers with Chart.js + Global Permanent Bar Value Labels Plugin
 */

var ChartManager = (function () {
  'use strict';

  var charts = {};
  var pluginRegistered = false;

  /**
   * Custom Chart.js plugin: draws numeric data labels directly on all bar charts
   * without needing hover. Supports vertical, horizontal, single, and stacked bars.
   */
  var barValueLabelsPlugin = {
    id: 'barValueLabels',
    afterDatasetsDraw: function (chart) {
      if (chart.config.type !== 'bar') return;
      var ctx = chart.ctx;
      var isHorizontal = chart.options && chart.options.indexAxis === 'y';
      var scales = chart.scales || {};
      var isStacked = Boolean(
        (scales.x && scales.x.options && scales.x.options.stacked) ||
        (scales.y && scales.y.options && scales.y.options.stacked)
      );

      ctx.save();
      ctx.font = "700 11px 'JetBrains Mono', 'Public Sans', sans-serif";
      var labelColor = cssVar('--text-primary') || '#181712';

      if (!isStacked) {
        chart.data.datasets.forEach(function (dataset, dsIdx) {
          var meta = chart.getDatasetMeta(dsIdx);
          if (meta.hidden) return;
          meta.data.forEach(function (bar, i) {
            var val = dataset.data[i];
            if (val === null || val === undefined || val === 0) return;
            ctx.fillStyle = labelColor;
            if (isHorizontal) {
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';
              ctx.fillText(String(val), bar.x + 6, bar.y);
            } else {
              ctx.textAlign = 'center';
              ctx.textBaseline = 'bottom';
              ctx.fillText(String(val), bar.x, bar.y - 4);
            }
          });
        });
      } else {
        // Stacked bar: draw segment labels inside if wide/tall enough, and total at outer tip
        var labelsCount = (chart.data.labels || []).length;
        for (var i = 0; i < labelsCount; i++) {
          var total = 0;
          var outerX = null;
          var outerY = null;
          var centerPos = null;

          chart.data.datasets.forEach(function (dataset, dsIdx) {
            var meta = chart.getDatasetMeta(dsIdx);
            if (meta.hidden || !meta.data[i]) return;
            var val = Number(dataset.data[i]) || 0;
            if (val <= 0) return;
            total += val;
            var bar = meta.data[i];
            if (isHorizontal) {
              var segW = Math.abs(bar.x - bar.base);
              if (segW >= 24) {
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(String(val), (bar.x + bar.base) / 2, bar.y);
              }
              if (outerX === null || bar.x > outerX) {
                outerX = bar.x;
                centerPos = bar.y;
              }
            } else {
              var segH = Math.abs(bar.base - bar.y);
              if (segH >= 18) {
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(String(val), bar.x, (bar.y + bar.base) / 2);
              }
              if (outerY === null || bar.y < outerY) {
                outerY = bar.y;
                centerPos = bar.x;
              }
            }
          });

          if (total > 0 && centerPos !== null) {
            ctx.fillStyle = labelColor;
            if (isHorizontal) {
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';
              ctx.fillText(String(total), outerX + 6, centerPos);
            } else {
              ctx.textAlign = 'center';
              ctx.textBaseline = 'bottom';
              ctx.fillText(String(total), centerPos, outerY - 4);
            }
          }
        }
      }
      ctx.restore();
    }
  };

  function initDefaults() {
    if (typeof Chart === 'undefined') return;
    Chart.defaults.font.family = "'Public Sans', system-ui, sans-serif";
    Chart.defaults.color = cssVar('--text-secondary');
    Chart.defaults.animation = false;
    if (!pluginRegistered && typeof Chart.register === 'function') {
      Chart.register(barValueLabelsPlugin);
      pluginRegistered = true;
    }
  }

  function destroy(name) {
    if (charts[name]) {
      charts[name].destroy();
      charts[name] = null;
    }
  }

  function baseGridOpts() {
    return {
      grid: { color: cssVar('--grid'), drawTicks: false },
      border: { color: cssVar('--axis') },
      ticks: { color: cssVar('--text-muted'), font: { size: 11 } }
    };
  }

  function tooltipStyle() {
    return {
      backgroundColor: cssVar('--surface-raised'),
      titleColor: cssVar('--text-primary'),
      bodyColor: cssVar('--text-secondary'),
      borderColor: cssVar('--border-strong'),
      borderWidth: 1,
      padding: 10,
      cornerRadius: 8,
      titleFont: { weight: '700', size: 12 },
      bodyFont: { size: 11.5 },
      displayColors: true,
      boxPadding: 4
    };
  }

  function shortLabel(str, maxLen) {
    str = String(str || 'Unassigned');
    if (str.length <= maxLen) return str;
    return str.slice(0, maxLen - 1) + '…';
  }

  // 1. Urgent Cases by Company (Tab 1 Left)
  function renderUrgentByCompanyChart(active, onDrill) {
    destroy('urgentCompany');
    var elCanvas = document.getElementById('chartUrgentCompany');
    if (!elCanvas) return;

    var urgentRecs = active.filter(function (r) { return r.priority === 'URGENT'; });
    var counts = {};
    urgentRecs.forEach(function (r) {
      var comp = r.company || 'Unassigned';
      counts[comp] = (counts[comp] || 0) + 1;
    });
    var entries = Object.keys(counts)
      .map(function (k) { return [k, counts[k]]; })
      .sort(function (a, b) { return b[1] - a[1]; })
      .slice(0, 12);

    var ctx = elCanvas.getContext('2d');
    charts.urgentCompany = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: entries.map(function (e) { return shortLabel(e[0], 22); }),
        datasets: [{
          label: 'Urgent Cases',
          data: entries.map(function (e) { return e[1]; }),
          backgroundColor: cssVar('--critical') || '#d03b3b',
          borderRadius: 5,
          borderSkipped: false,
          barPercentage: 0.6,
          categoryPercentage: 0.72
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 22 } },
        interaction: { mode: 'nearest', intersect: false },
        scales: {
          x: Object.assign({}, baseGridOpts(), {
            grid: { display: false },
            ticks: { color: cssVar('--text-muted'), font: { size: 10 }, maxRotation: 35, minRotation: 0 }
          }),
          y: Object.assign({ beginAtZero: true, ticks: { precision: 0 } }, baseGridOpts())
        },
        plugins: {
          legend: { display: false },
          tooltip: Object.assign(tooltipStyle(), {
            callbacks: {
              title: function (items) { return entries[items[0].dataIndex][0]; },
              label: function (c) { return c.parsed.y + ' urgent cases'; }
            }
          })
        },
        onClick: function (evt, elements) {
          if (!elements.length || typeof onDrill !== 'function') return;
          var comp = entries[elements[0].index][0];
          var recs = urgentRecs.filter(function (r) { return (r.company || 'Unassigned') === comp; });
          onDrill('Urgent · ' + comp, recs, 'active');
        }
      }
    });
  }

  // 2. High Priority Cases by Company (Tab 1 Right)
  function renderHighByCompanyChart(active, onDrill) {
    destroy('highCompany');
    var elCanvas = document.getElementById('chartHighCompany');
    if (!elCanvas) return;

    var highRecs = active.filter(function (r) { return r.priority === 'HIGH'; });
    var counts = {};
    highRecs.forEach(function (r) {
      var comp = r.company || 'Unassigned';
      counts[comp] = (counts[comp] || 0) + 1;
    });
    var entries = Object.keys(counts)
      .map(function (k) { return [k, counts[k]]; })
      .sort(function (a, b) { return b[1] - a[1]; })
      .slice(0, 12);

    var ctx = elCanvas.getContext('2d');
    charts.highCompany = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: entries.map(function (e) { return shortLabel(e[0], 22); }),
        datasets: [{
          label: 'High Cases',
          data: entries.map(function (e) { return e[1]; }),
          backgroundColor: cssVar('--serious') || '#ec835a',
          borderRadius: 5,
          borderSkipped: false,
          barPercentage: 0.6,
          categoryPercentage: 0.72
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 22 } },
        interaction: { mode: 'nearest', intersect: false },
        scales: {
          x: Object.assign({}, baseGridOpts(), {
            grid: { display: false },
            ticks: { color: cssVar('--text-muted'), font: { size: 10 }, maxRotation: 35, minRotation: 0 }
          }),
          y: Object.assign({ beginAtZero: true, ticks: { precision: 0 } }, baseGridOpts())
        },
        plugins: {
          legend: { display: false },
          tooltip: Object.assign(tooltipStyle(), {
            callbacks: {
              title: function (items) { return entries[items[0].dataIndex][0]; },
              label: function (c) { return c.parsed.y + ' high priority cases'; }
            }
          })
        },
        onClick: function (evt, elements) {
          if (!elements.length || typeof onDrill !== 'function') return;
          var comp = entries[elements[0].index][0];
          var recs = highRecs.filter(function (r) { return (r.company || 'Unassigned') === comp; });
          onDrill('High Priority · ' + comp, recs, 'active');
        }
      }
    });
  }

  // 3. Workload by SM PIC — Stacked Done & On Progress (Tab 2 Left)
  function renderPicStackedChart(active, completed, onDrill) {
    destroy('picStacked');
    var elCanvas = document.getElementById('chartPicStacked');
    if (!elCanvas) return;

    var picMap = {};
    completed.forEach(function (r) {
      var k = r.smPic || 'Unassigned';
      picMap[k] = picMap[k] || { done: 0, onProgress: 0 };
      picMap[k].done += 1;
    });
    active.forEach(function (r) {
      var k = r.smPic || 'Unassigned';
      picMap[k] = picMap[k] || { done: 0, onProgress: 0 };
      picMap[k].onProgress += 1;
    });

    var pics = Object.keys(picMap).sort(function (a, b) {
      return (picMap[b].done + picMap[b].onProgress) - (picMap[a].done + picMap[a].onProgress);
    });

    var doneColor = cssVar('--pastel-good-dark') || '#3d9970';
    var progColor = cssVar('--accent') || '#2a78d6';

    var ctx = elCanvas.getContext('2d');
    charts.picStacked = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: pics,
        datasets: [
          {
            label: 'Done (Completed)',
            data: pics.map(function (p) { return picMap[p].done; }),
            backgroundColor: doneColor,
            borderRadius: 4,
            borderSkipped: false,
            barPercentage: 0.58,
            categoryPercentage: 0.7
          },
          {
            label: 'On Progress',
            data: pics.map(function (p) { return picMap[p].onProgress; }),
            backgroundColor: progColor,
            borderRadius: 4,
            borderSkipped: false,
            barPercentage: 0.58,
            categoryPercentage: 0.7
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 22 } },
        interaction: { mode: 'nearest', intersect: false },
        scales: {
          x: Object.assign({ stacked: true }, baseGridOpts(), { grid: { display: false } }),
          y: Object.assign({ stacked: true, beginAtZero: true, ticks: { precision: 0 } }, baseGridOpts())
        },
        plugins: { legend: { display: false }, tooltip: tooltipStyle() },
        onClick: function (evt, elements) {
          if (!elements.length || typeof onDrill !== 'function') return;
          var el = elements[0];
          var pic = pics[el.index];
          if (el.datasetIndex === 0) {
            var doneRecs = completed.filter(function (r) { return (r.smPic || 'Unassigned') === pic; });
            onDrill('SM PIC · ' + pic + ' (Done)', doneRecs, 'completed');
          } else {
            var progRecs = active.filter(function (r) { return (r.smPic || 'Unassigned') === pic; });
            onDrill('SM PIC · ' + pic + ' (On Progress)', progRecs, 'active');
          }
        }
      }
    });

    var legendEl = document.getElementById('legendPicStacked');
    if (legendEl) {
      legendEl.innerHTML =
        '<span class="legend-item"><span class="legend-dot" style="background:' + doneColor + '"></span>Done (Completed)</span>' +
        '<span class="legend-item"><span class="legend-dot" style="background:' + progColor + '"></span>On Progress</span>';
    }
  }

  // 4. Completion SLA Performance (Tab 2 Right — Order: Late > 0-7 > 7-20 > 21+, Pastel Colors)
  function renderSlaChart(completedFiltered, onDrill) {
    destroy('sla');
    var elCanvas = document.getElementById('chartSla');
    if (!elCanvas) return;

    var counts = { 'Late': 0, '0 - 7': 0, '7 - 20': 0, '21 Up': 0 };
    completedFiltered.forEach(function (r) { if (r.sla && counts.hasOwnProperty(r.sla)) counts[r.sla] += 1; });
    var labels = SLA_ORDER.map(function (k) { return SLA_LABEL[k]; });
    var data = SLA_ORDER.map(function (k) { return counts[k]; });
    var colors = SLA_ORDER.map(function (k) { return cssVar(SLA_COLOR_VAR[k]); });

    var ctx = elCanvas.getContext('2d');
    charts.sla = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          data: data,
          backgroundColor: colors,
          borderRadius: 5,
          borderSkipped: false,
          barPercentage: 0.55,
          categoryPercentage: 0.7
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 22 } },
        interaction: { mode: 'nearest', intersect: false },
        scales: {
          x: Object.assign({}, baseGridOpts(), { grid: { display: false } }),
          y: Object.assign({ beginAtZero: true, ticks: { precision: 0 } }, baseGridOpts())
        },
        plugins: { legend: { display: false }, tooltip: tooltipStyle() },
        onClick: function (evt, elements) {
          if (!elements.length || typeof onDrill !== 'function') return;
          var key = SLA_ORDER[elements[0].index];
          var recs = completedFiltered.filter(function (r) { return r.sla === key; });
          onDrill('SLA · ' + SLA_LABEL[key], recs, 'completed');
        }
      }
    });
  }

  // 5. On Progress Backlog by Company — Stacked by Priority (Tab 2 Bottom)
  function renderCompanyBacklogChart(active, onDrill) {
    destroy('companyBacklog');
    var elCanvas = document.getElementById('chartCompanyBacklog');
    if (!elCanvas) return;

    var byComp = {};
    active.forEach(function (r) {
      var comp = r.company || 'Unassigned';
      if (!byComp[comp]) byComp[comp] = { URGENT: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
      if (r.priority && byComp[comp].hasOwnProperty(r.priority)) {
        byComp[comp][r.priority] += 1;
      }
    });

    var companies = Object.keys(byComp).map(function (c) {
      var v = byComp[c];
      return [c, v.URGENT + v.HIGH + v.MEDIUM + v.LOW];
    }).sort(function (a, b) { return b[1] - a[1]; }).map(function (e) { return e[0]; });

    // Dynamically expand container height so all companies are readable
    var boxEl = document.getElementById('boxCompanyBacklog');
    if (boxEl) {
      var dynH = Math.max(280, companies.length * 28 + 60);
      boxEl.style.height = dynH + 'px';
    }

    var datasets = PRIORITY_ORDER.map(function (p) {
      return {
        label: p,
        data: companies.map(function (c) { return byComp[c][p]; }),
        backgroundColor: cssVar(PRIORITY_COLOR_VAR[p]),
        borderRadius: 4,
        borderSkipped: false,
        barPercentage: 0.65,
        categoryPercentage: 0.78
      };
    });

    var ctx = elCanvas.getContext('2d');
    charts.companyBacklog = new Chart(ctx, {
      type: 'bar',
      data: { labels: companies, datasets: datasets },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { right: 36 } },
        interaction: { mode: 'nearest', intersect: false },
        scales: {
          x: Object.assign({ stacked: true, beginAtZero: true, ticks: { precision: 0 } }, baseGridOpts()),
          y: Object.assign({ stacked: true, ticks: { color: cssVar('--text-secondary'), font: { size: 11 } } }, baseGridOpts())
        },
        plugins: { legend: { display: false }, tooltip: tooltipStyle() },
        onClick: function (evt, elements) {
          if (!elements.length || typeof onDrill !== 'function') return;
          var el = elements[0];
          var priority = PRIORITY_ORDER[el.datasetIndex];
          var comp = companies[el.index];
          var recs = active.filter(function (r) { return (r.company || 'Unassigned') === comp && r.priority === priority; });
          onDrill(comp + ' · Priority ' + priority, recs, 'active');
        }
      }
    });

    var legendEl = document.getElementById('legendCompanyBacklog');
    if (legendEl) {
      legendEl.innerHTML = PRIORITY_ORDER.map(function (p) {
        return '<span class="legend-item"><span class="legend-dot" style="background:' + cssVar(PRIORITY_COLOR_VAR[p]) + '"></span>' + p + '</span>';
      }).join('');
    }
  }

  return {
    initDefaults: initDefaults,
    renderUrgentByCompanyChart: renderUrgentByCompanyChart,
    renderHighByCompanyChart: renderHighByCompanyChart,
    renderPicStackedChart: renderPicStackedChart,
    renderSlaChart: renderSlaChart,
    renderCompanyBacklogChart: renderCompanyBacklogChart,
    destroyAll: function () {
      Object.keys(charts).forEach(destroy);
    }
  };
})();
