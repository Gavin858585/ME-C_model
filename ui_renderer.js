/**
 * Everllence ME-C HMI Renderer, Interactive P&ID Mimic, Trend Plotter & Scenario Controller
 */

(function (global) {
  'use strict';

  const model = new global.MECStartModel();
  const C = global.MEC_CONSTANTS;

  const dom = {
    hdrState: document.getElementById('hdr-state'),
    hdrMode: document.getElementById('hdr-mode'),
    hdrDir: document.getElementById('hdr-dir'),
    hdrRpm: document.getElementById('hdr-rpm'),
    hdrAir: document.getElementById('hdr-air'),
    hdrComm: document.getElementById('hdr-comm'),
    kpiStatePill: document.getElementById('kpi-state-pill'),
    kpiCommPill: document.getElementById('kpi-comm-pill'),

    commLossBanner: document.getElementById('comm-loss-banner'),
    activeAlarmBanner: document.getElementById('active-alarm-banner'),
    bannerAlmSev: document.getElementById('banner-alm-sev'),
    bannerAlmText: document.getElementById('banner-alm-text'),
    tabAlmCount: document.getElementById('tab-alm-count'),

    seqStepLabel: document.getElementById('seq-step-label'),
    seqSubMsg: document.getElementById('seq-sub-msg'),
    stepperNodes: document.querySelectorAll('#sequence-stepper .step-node'),
    pidContainer: document.getElementById('pid-container'),
    telemetryQualityBadge: document.getElementById('telemetry-quality-badge'),

    valAirRec: document.getElementById('val-air-rec'),
    barAirRec: document.getElementById('bar-air-rec'),
    valAirCtrl: document.getElementById('val-air-ctrl'),
    barAirCtrl: document.getElementById('bar-air-ctrl'),
    valLo: document.getElementById('val-lo'),
    barLo: document.getElementById('bar-lo'),
    valHps: document.getElementById('val-hps'),
    barHps: document.getElementById('bar-hps'),
    valRpm: document.getElementById('val-rpm'),
    barRpm: document.getElementById('bar-rpm'),
    valRpmSub: document.getElementById('val-rpm-sub'),
    valFuel: document.getElementById('val-fuel'),
    barFuel: document.getElementById('bar-fuel'),
    valFuelSub: document.getElementById('val-fuel-sub'),

    crankAngleReadout: document.getElementById('crank-angle-readout'),
    cylinderMonitor: document.getElementById('cylinder-monitor'),
    ovCFail: document.getElementById('ov-c-fail'),
    ovCTotal: document.getElementById('ov-c-total'),
    ovTStart: document.getElementById('ov-t-start'),
    ovTValve: document.getElementById('ov-t-valve'),

    ctrlLockBadge: document.getElementById('ctrl-lock-badge'),
    stationHint: document.getElementById('station-hint'),
    modeHint: document.getElementById('mode-hint'),
    permissiveMatrix: document.getElementById('permissive-matrix'),
    permSummaryBadge: document.getElementById('perm-summary-badge'),

    plcLadderView: document.getElementById('plc-ladder-view'),
    tcTableBody: document.getElementById('tc-table-body'),
    dioStatusGrid: document.getElementById('dio-status-grid'),
    addaTableBody: document.getElementById('adda-table-body'),

    trendCanvas: document.getElementById('trend-canvas'),
    activeAlarmsBody: document.getElementById('active-alarms-body'),
    eventLogBody: document.getElementById('event-log-body'),

    sbSafetyLatch: document.getElementById('sb-safety-latch'),
    sbLockout: document.getElementById('sb-lockout'),
    sbDoMsv: document.getElementById('sb-do-msv'),
    sbDoFuel: document.getElementById('sb-do-fuel')
  };

  function initStaticViews() {
    // Build 6-cylinder cards once
    let cylHtml = '';
    for (let i = 1; i <= 6; i++) {
      cylHtml += `
        <div class="cyl-card" id="cyl-card-${i}">
          <div class="cyl-title">CYL ${i}</div>
          <div class="cyl-piston-track"><div class="cyl-piston" id="cyl-piston-${i}"></div></div>
          <div class="cyl-valve-badge" id="cyl-badge-${i}">IDLE</div>
        </div>`;
    }
    dom.cylinderMonitor.innerHTML = cylHtml;

    // Build P&ID SVG Mimic once
    dom.pidContainer.innerHTML = `
      <svg viewBox="0 0 820 430" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="arr-air" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8"/>
          </marker>
          <marker id="arr-ctrl" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#22d3ee"/>
          </marker>
        </defs>

        <!-- Background Frame -->
        <rect x="4" y="4" width="812" height="422" rx="8" fill="#0c141f" stroke="#1e293b"/>

        <!-- Main Air Compressor -->
        <g id="svg-comp">
          <rect x="20" y="34" width="110" height="58" rx="6" fill="#162232" stroke="#475569" stroke-width="2"/>
          <text x="75" y="56" fill="#e2e8f0" font-size="11" font-weight="bold" text-anchor="middle">主空氣壓縮機</text>
          <text x="75" y="72" fill="#94a3b8" font-size="10" text-anchor="middle" id="svg-comp-status">STANDBY</text>
        </g>

        <!-- Line: Compressor -> Air Receiver -->
        <path d="M 130 63 L 180 63" stroke="#38bdf8" stroke-width="4" id="pipe-comp" marker-end="url(#arr-air)"/>

        <!-- Main Starting Air Receiver (30 bar) -->
        <g id="svg-receiver">
          <rect x="186" y="24" width="118" height="90" rx="14" fill="#162232" stroke="#38bdf8" stroke-width="2.5"/>
          <text x="245" y="46" fill="#bae6fd" font-size="11" font-weight="bold" text-anchor="middle">起動空氣瓶</text>
          <text x="245" y="62" fill="#7dd3fc" font-size="10" text-anchor="middle">Air Receiver</text>
          <text x="245" y="84" fill="#ffffff" font-size="15" font-weight="bold" font-family="monospace" text-anchor="middle" id="svg-pt01">30.0 bar</text>
          <text x="245" y="102" fill="#94a3b8" font-size="9.5" text-anchor="middle">PT-01 (AI-01)</text>
        </g>

        <!-- Control Air Reducer Branch (30 bar -> 7 bar) -->
        <path d="M 245 114 L 245 175 L 285 175" fill="none" stroke="#22d3ee" stroke-width="3"/>
        <polygon points="285,163 325,175 285,187" fill="#162232" stroke="#22d3ee" stroke-width="2"/>
        <text x="305" y="202" fill="#67e8f9" font-size="10" text-anchor="middle">減壓站 7 bar</text>
        <path d="M 325 175 L 405 175" stroke="#22d3ee" stroke-width="3" id="pipe-ctrl"/>
        <rect x="335" y="140" width="76" height="28" rx="4" fill="#111a26" stroke="#22d3ee"/>
        <text x="373" y="158" fill="#67e8f9" font-size="11" font-family="monospace" text-anchor="middle" id="svg-pt02">7.0 bar</text>

        <!-- Control Air Solenoid Pilot to MSV -->
        <path d="M 405 175 L 435 175 L 435 104" fill="none" stroke="#22d3ee" stroke-width="2.5" stroke-dasharray="4 3" id="pipe-pilot"/>
        <rect x="392" y="114" width="86" height="22" rx="4" fill="#162232" stroke="#38bdf8" id="svg-solenoid-box"/>
        <text x="435" y="129" fill="#e2e8f0" font-size="9.5" font-weight="bold" text-anchor="middle" id="svg-solenoid-txt">DO 電磁先導閥</text>

        <!-- Main 30 bar Pipe to MSV -->
        <path d="M 304 68 L 395 68" stroke="#38bdf8" stroke-width="5" id="pipe-air-in"/>

        <!-- Main Starting Valve (MSV) -->
        <g id="svg-msv">
          <rect x="395" y="42" width="90" height="52" rx="6" fill="#1c2b3f" stroke="#94a3b8" stroke-width="2.5" id="svg-msv-box"/>
          <text x="440" y="61" fill="#f8fafc" font-size="11" font-weight="bold" text-anchor="middle">主起動閥 MSV</text>
          <text x="440" y="77" fill="#38bdf8" font-size="10.5" font-family="monospace" text-anchor="middle" id="svg-msv-state">CLOSED (0%)</text>
          <circle cx="408" cy="86" r="4" fill="#10b981" id="led-msv-cls"/>
          <circle cx="472" cy="86" r="4" fill="#334155" id="led-msv-opn"/>
        </g>

        <!-- Slow Turning Bypass Valve -->
        <path d="M 355 68 L 355 24 L 520 24 L 520 68" fill="none" stroke="#64748b" stroke-width="2.5" id="pipe-slowturn"/>
        <rect x="398" y="13" width="84" height="22" rx="4" fill="#162232" stroke="#64748b" id="svg-st-box"/>
        <text x="440" y="28" fill="#cbd5e1" font-size="9.5" font-weight="bold" text-anchor="middle" id="svg-st-txt">慢轉旁通閥 OFF</text>

        <!-- Starting Air Manifold to 6 Cylinders -->
        <path d="M 485 68 L 570 68" stroke="#475569" stroke-width="5" id="pipe-manifold-in"/>
        <rect x="570" y="34" width="225" height="175" rx="8" fill="#111a26" stroke="#334155" stroke-width="2"/>
        <text x="682" y="53" fill="#f8fafc" font-size="11.5" font-weight="bold" text-anchor="middle">ME-C 6缸氣缸起動閥 &amp; FIVA 噴油</text>

        <!-- Manifold Header -->
        <line x1="585" y1="74" x2="780" y2="74" stroke="#475569" stroke-width="4" id="pipe-cyl-header"/>
        <!-- 6 Cylinder Drops in SVG -->
        <g id="svg-cylinders">
          <g transform="translate(592, 82)"><rect width="24" height="64" rx="3" fill="#1e293b" stroke="#475569" id="svg-c1"/><text x="12" y="36" fill="#cbd5e1" font-size="10" font-weight="bold" text-anchor="middle">#1</text></g>
          <g transform="translate(624, 82)"><rect width="24" height="64" rx="3" fill="#1e293b" stroke="#475569" id="svg-c2"/><text x="12" y="36" fill="#cbd5e1" font-size="10" font-weight="bold" text-anchor="middle">#2</text></g>
          <g transform="translate(656, 82)"><rect width="24" height="64" rx="3" fill="#1e293b" stroke="#475569" id="svg-c3"/><text x="12" y="36" fill="#cbd5e1" font-size="10" font-weight="bold" text-anchor="middle">#3</text></g>
          <g transform="translate(688, 82)"><rect width="24" height="64" rx="3" fill="#1e293b" stroke="#475569" id="svg-c4"/><text x="12" y="36" fill="#cbd5e1" font-size="10" font-weight="bold" text-anchor="middle">#4</text></g>
          <g transform="translate(720, 82)"><rect width="24" height="64" rx="3" fill="#1e293b" stroke="#475569" id="svg-c5"/><text x="12" y="36" fill="#cbd5e1" font-size="10" font-weight="bold" text-anchor="middle">#5</text></g>
          <g transform="translate(752, 82)"><rect width="24" height="64" rx="3" fill="#1e293b" stroke="#475569" id="svg-c6"/><text x="12" y="36" fill="#cbd5e1" font-size="10" font-weight="bold" text-anchor="middle">#6</text></g>
        </g>
        <text x="682" y="168" fill="#94a3b8" font-size="10" text-anchor="middle" id="svg-ccu-status">CCU: 待機中 | 燃油指數: 0.0%</text>
        <text x="682" y="190" fill="#38bdf8" font-size="12" font-weight="bold" font-family="monospace" text-anchor="middle" id="svg-eng-rpm">0.0 RPM (STOP)</text>

        <!-- Bottom Row: Auxiliaries & ECS Architecture -->
        <g transform="translate(20, 238)">
          <rect width="175" height="75" rx="6" fill="#162232" stroke="#a78bfa" stroke-width="1.8" id="svg-lo-box"/>
          <text x="87" y="22" fill="#ddd6fe" font-size="11" font-weight="bold" text-anchor="middle">主滑油系統 (Main L.O.)</text>
          <text x="87" y="44" fill="#ffffff" font-size="14" font-weight="bold" font-family="monospace" text-anchor="middle" id="svg-lo-val">2.80 bar</text>
          <text x="87" y="62" fill="#94a3b8" font-size="9.5" text-anchor="middle">許可 ≥ 1.8 | 跳脫 &lt; 1.2 bar</text>
        </g>

        <g transform="translate(212, 238)">
          <rect width="185" height="75" rx="6" fill="#162232" stroke="#f59e0b" stroke-width="1.8" id="svg-hps-box"/>
          <text x="92" y="22" fill="#fde68a" font-size="11" font-weight="bold" text-anchor="middle">ME-C HPS 伺服油系統</text>
          <text x="92" y="44" fill="#ffffff" font-size="14" font-weight="bold" font-family="monospace" text-anchor="middle" id="svg-hps-val">280 bar</text>
          <text x="92" y="62" fill="#94a3b8" font-size="9.5" text-anchor="middle">驅動 FIVA &amp; 排氣閥 (≥ 180 bar)</text>
        </g>

        <g transform="translate(414, 238)">
          <rect width="180" height="75" rx="6" fill="#162232" stroke="#10b981" stroke-width="1.8" id="svg-tg-box"/>
          <text x="90" y="22" fill="#a7f3d0" font-size="11" font-weight="bold" text-anchor="middle">盤車機 &amp; 掃氣風機</text>
          <text x="90" y="43" fill="#ffffff" font-size="11" font-weight="bold" text-anchor="middle" id="svg-tg-val">盤車機: 脫開 (OK)</text>
          <text x="90" y="61" fill="#94a3b8" font-size="10" text-anchor="middle" id="svg-blw-val">輔助風機: ON</text>
        </g>

        <g transform="translate(610, 238)">
          <rect width="185" height="75" rx="6" fill="#162232" stroke="#38bdf8" stroke-width="1.8" id="svg-ecs-box"/>
          <text x="92" y="22" fill="#bae6fd" font-size="11" font-weight="bold" text-anchor="middle">ECS / PLC 核心控制</text>
          <text x="92" y="43" fill="#ffffff" font-size="11" font-weight="bold" text-anchor="middle" id="svg-ecs-mode">BRIDGE / AUTO</text>
          <text x="92" y="61" fill="#94a3b8" font-size="10" text-anchor="middle" id="svg-ecs-lock">鎖存: NORMAL</text>
        </g>

        <!-- Safety Loop Bar -->
        <rect x="20" y="334" width="775" height="72" rx="6" fill="#111a26" stroke="#293b52"/>
        <text x="36" y="356" fill="#94a3b8" font-size="11" font-weight="bold">ECS 安全保護鏈 (EICU / ECU Safety Interlock Summary)：</text>
        <text x="36" y="378" fill="#10b981" font-size="12" font-weight="bold" id="svg-safety-summary">全部起動許可就緒 — 可接受正車 / 倒車起動命令</text>
        <text x="36" y="396" fill="#64748b" font-size="10" id="svg-timer-summary">T_VALVE_FB: 0.0s | T_START_WIN: 0.0s | C_START_FAIL: 0 / 3</text>
      </svg>
    `;
  }

  function bindEvents() {
    // Tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
      });
    });

    // Comm Loss checkbox
    document.getElementById('chk-comm-loss').addEventListener('change', (e) => {
      model.commLost = e.target.checked;
      model.logEvent(model.commLost ? 'FAULT' : 'INFO', model.commLost ? 'ECS / PLC 通訊中斷 (Watchdog Timeout)!' : 'ECS / PLC 通訊恢復連線');
      render();
    });

    // Pause & Reset Sim
    document.getElementById('btn-sim-pause').addEventListener('click', (e) => {
      model.paused = !model.paused;
      e.target.textContent = model.paused ? '繼續模擬' : '暫停模擬';
    });

    document.getElementById('btn-reset-sim').addEventListener('click', () => {
      model.reset();
      syncInputControlsFromModel();
      render();
    });

    // Station Switch
    document.querySelectorAll('[data-station]').forEach((btn) => {
      btn.addEventListener('click', () => {
        model.setStation(btn.dataset.station);
        syncInputControlsFromModel();
        render();
      });
    });

    // Op Mode Switch
    document.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        model.setOpMode(btn.dataset.mode);
        syncInputControlsFromModel();
        render();
      });
    });

    // Telegraph Buttons
    document.querySelectorAll('.tele-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        model.issueTelegraph(btn.dataset.dir, btn.dataset.notch, Number(btn.dataset.rpm), model.station);
        render();
      });
    });

    // Manual Pushbuttons
    document.getElementById('btn-man-ahead').addEventListener('click', () => { model.manualSelectDir('AHEAD'); render(); });
    document.getElementById('btn-man-astern').addEventListener('click', () => { model.manualSelectDir('ASTERN'); render(); });
    document.getElementById('btn-man-slowturn').addEventListener('click', () => { model.manualSlowTurn(); render(); });
    document.getElementById('btn-man-airstart').addEventListener('click', () => { model.manualAirStart(); render(); });
    document.getElementById('btn-man-fuel').addEventListener('click', () => { model.manualFuelEnable(); render(); });
    document.getElementById('btn-man-stop').addEventListener('click', () => { model.stopEngine('手動停機 (Manual Stop)'); render(); });

    // Safety Buttons
    document.getElementById('btn-estop').addEventListener('click', () => { model.triggerEStop(); render(); });
    document.getElementById('btn-manual-reset').addEventListener('click', () => { appUI.manualReset(); });

    // Auxiliaries & Air Sliders
    document.getElementById('chk-auto-comp').addEventListener('change', (e) => {
      model.autoCompressor = e.target.checked;
      if (!model.autoCompressor) model.compressorRunning = false;
      model.logEvent('OP', `主空壓機自動補氣：${model.autoCompressor ? 'ON' : 'OFF'}`);
    });
    document.getElementById('btn-bleed-air').addEventListener('click', () => {
      model.autoCompressor = false;
      model.compressorRunning = false;
      document.getElementById('chk-auto-comp').checked = false;
      model.airReceiverBar = Math.max(0, model.airReceiverBar - 4.0);
      model.logEvent('OP', `手動洩放起動空氣 (-4.0 bar)，目前 ${model.airReceiverBar.toFixed(1)} bar`);
    });
    document.getElementById('btn-toggle-turning').addEventListener('click', () => {
      model.turningGearEngaged = !model.turningGearEngaged;
      model.logEvent('OP', `盤車機狀態切換為：${model.turningGearEngaged ? '嚙合 (ENGAGED)' : '脫開 (DISENGAGED)'}`);
    });
    document.getElementById('btn-toggle-lo').addEventListener('click', () => {
      model.lubeOilPumpOn = !model.lubeOilPumpOn;
      model.logEvent('OP', `主滑油泵：${model.lubeOilPumpOn ? 'ON' : 'OFF'}`);
    });
    document.getElementById('btn-toggle-hps').addEventListener('click', () => {
      model.hpsPumpOn = !model.hpsPumpOn;
      model.logEvent('OP', `HPS 液壓伺服油泵：${model.hpsPumpOn ? 'ON' : 'OFF'}`);
    });
    document.getElementById('btn-toggle-blower').addEventListener('click', () => {
      model.auxBlowerRunning = !model.auxBlowerRunning;
      model.logEvent('OP', `輔助掃氣鼓風機：${model.auxBlowerRunning ? 'ON' : 'OFF'}`);
    });
    document.getElementById('chk-cold-engine').addEventListener('change', (e) => {
      model.coldEngineSlowTurnReq = e.target.checked;
      if (e.target.checked) model.slowTurnDone = false;
    });

    document.getElementById('rng-air-press').addEventListener('input', (e) => {
      model.autoCompressor = false;
      model.compressorRunning = false;
      document.getElementById('chk-auto-comp').checked = false;
      model.airReceiverBar = Number(e.target.value);
    });
    document.getElementById('rng-ctrl-press').addEventListener('input', (e) => {
      model.controlAirBar = Number(e.target.value);
    });

    // Fault Injection Checkboxes
    document.querySelectorAll('[data-fault]').forEach((chk) => {
      chk.addEventListener('change', (e) => {
        const key = e.target.dataset.fault;
        model.faults[key] = e.target.checked;
        model.logEvent('WARN', `故障注入 [${key}]：${e.target.checked ? '啟用 (INJECTED)' : '解除 (CLEARED)'}`);
      });
    });

    document.getElementById('btn-clear-faults').addEventListener('click', () => {
      Object.keys(model.faults).forEach((k) => { model.faults[k] = false; });
      model.eStopActive = false;
      model.turningGearEngaged = false;
      model.lubeOilPumpOn = true;
      model.hpsPumpOn = true;
      model.auxBlowerRunning = true;
      model.autoCompressor = true;
      model.airReceiverBar = Math.max(model.airReceiverBar, 30.0);
      model.controlAirBar = 7.0;
      document.querySelectorAll('[data-fault]').forEach((c) => { c.checked = false; });
      document.getElementById('chk-auto-comp').checked = true;
      model.logEvent('OP', '已清除所有故障注入條件，請執行人工復歸 (Manual Reset)');
      render();
    });

    // Scenarios
    document.querySelectorAll('[data-scenario]').forEach((btn) => {
      btn.addEventListener('click', () => runScenario(btn.dataset.scenario));
    });

    // Trends & Logs
    document.getElementById('btn-clear-trend').addEventListener('click', () => {
      model.trendData = [];
      drawTrends([]);
    });
    document.getElementById('btn-clear-events').addEventListener('click', () => {
      model.eventLog = [];
      model.logEvent('OP', '事件紀錄已清除');
      render();
    });
    document.getElementById('btn-export-csv').addEventListener('click', () => {
      const csv = model.exportEventsCSV();
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ME-C_Start_Events_${Date.now()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  function runScenario(name) {
    if (name === 'auto_cold_start') {
      model.reset();
      model.coldEngineSlowTurnReq = true;
      model.slowTurnDone = false;
      syncInputControlsFromModel();
      model.issueTelegraph('AHEAD', 'HALF', 65, 'BRIDGE');
    } else if (name === 'auto_warm_start') {
      model.reset();
      model.coldEngineSlowTurnReq = false;
      model.slowTurnDone = true;
      syncInputControlsFromModel();
      model.issueTelegraph('AHEAD', 'SLOW', 48, 'BRIDGE');
    } else if (name === 'reverse_maneuver') {
      if (!model.engineRunning || model.activeDir !== 'AHEAD') {
        model.reset();
        model.coldEngineSlowTurnReq = false;
        model.slowTurnDone = true;
        model.rpm = 48.0;
        model.activeDir = 'AHEAD';
        model.requestedDir = 'AHEAD';
        model.targetRpm = 48;
        model.doFuelEnable = true;
        model.engineRunning = true;
        model.state = 'RUNNING';
        model.stepNum = 5;
        model.logEvent('SEQ', '設定主機於 48 RPM 正車運轉，準備測試換向倒車');
      }
      syncInputControlsFromModel();
      model.issueTelegraph('ASTERN', 'HALF', 60, model.station === 'LOP' ? 'ECR' : model.station);
    }
    render();
  }

  function syncInputControlsFromModel() {
    document.getElementById('chk-comm-loss').checked = model.commLost;
    document.getElementById('chk-auto-comp').checked = model.autoCompressor;
    document.getElementById('chk-cold-engine').checked = model.coldEngineSlowTurnReq;
    document.getElementById('rng-air-press').value = model.airReceiverBar;
    document.getElementById('rng-ctrl-press').value = model.controlAirBar;
    document.querySelectorAll('[data-fault]').forEach((c) => {
      c.checked = !!model.faults[c.dataset.fault];
    });
  }

  function render() {
    const s = model.getDisplaySnapshot();
    const isStale = s.commStatus === 'LOST';

    // Banners
    dom.commLossBanner.classList.toggle('hidden', !isStale);
    if (s.alarms.length > 0 && !isStale) {
      const top = s.alarms[0];
      dom.activeAlarmBanner.classList.remove('hidden');
      dom.activeAlarmBanner.classList.toggle('alarm-warning', top.severity === 'WARNING');
      dom.bannerAlmSev.textContent = top.severity;
      dom.bannerAlmText.textContent = `[${top.code}] ${top.message} (${s.alarms.length} 筆警報作用中)`;
    } else {
      dom.activeAlarmBanner.classList.add('hidden');
    }
    dom.tabAlmCount.textContent = s.alarms.length;

    // Header KPIs
    dom.hdrState.textContent = isStale ? 'COMM LOST' : s.state;
    dom.hdrMode.textContent = `${s.station} / ${s.opMode}`;
    dom.hdrDir.textContent = s.activeDir;
    dom.hdrRpm.textContent = isStale ? '--- RPM' : `${s.rpm.toFixed(1)} RPM`;
    dom.hdrAir.textContent = isStale ? '--- bar' : `${s.airReceiverBar.toFixed(1)} bar`;
    dom.hdrComm.textContent = isStale ? 'OFFLINE (STALE)' : 'ONLINE';

    dom.kpiCommPill.classList.toggle('status-crit', isStale);
    dom.kpiCommPill.classList.toggle('status-ok', !isStale);
    dom.kpiStatePill.classList.toggle('status-crit', s.state === 'LOCKOUT' || s.state === 'FAULT_STOP');
    dom.kpiStatePill.classList.toggle('status-ok', s.state === 'RUNNING');

    // Quality badge
    dom.telemetryQualityBadge.textContent = isStale ? 'BAD / NON-REALTIME' : 'GOOD (REALTIME)';
    dom.telemetryQualityBadge.className = 'quality-badge ' + (isStale ? 'bad' : 'good');

    // Sequence Stepper
    const stepNames = {
      0: 'STEP 0 — 待機 (IDLE)',
      1: 'STEP 1 — 起動許可與互鎖檢查',
      2: 'STEP 2 — 慢轉檢漏 (Slow Turning)',
      3: 'STEP 3 — 主起動閥供氣加速',
      4: 'STEP 4 — FIVA 燃油噴射點火',
      5: 'STEP 5 — 主機運轉 (已切氣)',
      9: 'STEP 9 — 安全跳脫 / 起動鎖定'
    };
    dom.seqStepLabel.textContent = stepNames[s.stepNum] || s.state;
    dom.seqSubMsg.textContent = isStale ? '通訊中斷 — 狀態凍結' : s.subMsg;
    dom.stepperNodes.forEach((node) => {
      const n = Number(node.dataset.step);
      node.classList.remove('active', 'passed');
      if (s.stepNum === n) {
        node.classList.add('active');
      } else if (s.stepNum !== 9 && n < s.stepNum && n !== 9) {
        node.classList.add('passed');
      }
    });

    // Gauges
    document.querySelectorAll('.metric-box').forEach((box) => box.classList.toggle('stale', isStale));
    dom.valAirRec.innerHTML = `${s.airReceiverBar.toFixed(1)} <small>bar</small>`;
    dom.barAirRec.style.width = `${(s.airReceiverBar / 35) * 100}%`;
    dom.barAirRec.className = 'bar-fill ' + (s.airReceiverBar < 15 ? 'bar-crit' : s.airReceiverBar < 25 ? 'bar-warn' : '');

    dom.valAirCtrl.innerHTML = `${s.controlAirBar.toFixed(1)} <small>bar</small>`;
    dom.barAirCtrl.style.width = `${(s.controlAirBar / 10) * 100}%`;
    dom.barAirCtrl.className = 'bar-fill ' + (s.controlAirBar < 5.0 ? 'bar-crit' : s.controlAirBar < 5.5 ? 'bar-warn' : '');

    dom.valLo.innerHTML = `${s.lubeOilBar.toFixed(2)} <small>bar</small>`;
    dom.barLo.style.width = `${(s.lubeOilBar / 4) * 100}%`;
    dom.barLo.className = 'bar-fill ' + (s.lubeOilBar < 1.2 ? 'bar-crit' : s.lubeOilBar < 1.8 ? 'bar-warn' : '');

    dom.valHps.innerHTML = `${s.hpsServoBar.toFixed(0)} <small>bar</small>`;
    dom.barHps.style.width = `${(s.hpsServoBar / 350) * 100}%`;
    dom.barHps.className = 'bar-fill ' + (s.hpsServoBar < 180 ? 'bar-crit' : '');

    dom.valRpm.innerHTML = `${s.rpm.toFixed(1)} <small>RPM</small>`;
    dom.barRpm.style.width = `${Math.min(100, (s.rpm / 100) * 100)}%`;
    dom.valRpmSub.textContent = `目標: ${s.targetRpm} RPM | 點火: 18 | 超速: 95`;

    dom.valFuel.innerHTML = `${s.fuelIndex.toFixed(1)} <small>%</small>`;
    dom.barFuel.style.width = `${s.fuelIndex}%`;
    dom.valFuelSub.textContent = `CCU 噴射致能: ${s.doFuelEnable ? 'ON (FIVA Active)' : 'OFF'}`;

    // Timers & Counters Overview
    dom.ovCFail.textContent = `${s.startFailCounter} / ${C.MAX_START_RETRIES}`;
    dom.ovCTotal.textContent = `${s.totalStarts}`;
    dom.ovTStart.textContent = `${s.tStartWindow.toFixed(1)} / ${C.T_START_WINDOW_SET.toFixed(1)}s`;
    dom.ovTValve.textContent = `${s.tValveFb.toFixed(1)} / ${C.T_VALVE_FB_SET.toFixed(1)}s`;

    // 6-Cylinder Animation
    renderCylinders(s);

    // P&ID SVG Update
    updatePidSvg(s);

    // Control Desk State
    renderControlDesk(s);

    // PLC Ladder, Timers/Counters, DIO & AD/DA
    renderPlcTab(s);

    // Alarms & Events
    renderAlarmsAndEvents(s);

    // Sidebar Latch Status
    dom.sbSafetyLatch.textContent = s.latchedFaults.length > 0 ? s.latchedFaults.join(', ') : 'NORMAL';
    dom.sbSafetyLatch.style.color = s.latchedFaults.length > 0 ? '#f87171' : '#34d399';
    dom.sbLockout.textContent = s.startLockout ? 'LOCKOUT (BLOCKED)' : 'NO';
    dom.sbLockout.style.color = s.startLockout ? '#f87171' : '#34d399';
    dom.sbDoMsv.textContent = s.doMsvOpen ? 'TRUE (OPEN)' : 'FALSE (CLOSE)';
    dom.sbDoFuel.textContent = s.doFuelEnable ? 'TRUE (INJECT)' : 'FALSE (CUT)';

    // Trends
    drawTrends(s.trendData);
  }

  function renderCylinders(s) {
    dom.crankAngleReadout.textContent = `CRANK: ${s.crankAngle.toFixed(0)}° (${s.activeDir})`;
    const offsets = C.CYL_CRANK_OFFSET;
    const dirSign = s.activeDir === 'ASTERN' ? -1 : 1;
    const isMoving = s.rpm > 0.3;

    for (let i = 1; i <= 6; i++) {
      const card = document.getElementById(`cyl-card-${i}`);
      const piston = document.getElementById(`cyl-piston-${i}`);
      const badge = document.getElementById(`cyl-badge-${i}`);
      const svgCyl = document.getElementById(`svg-c${i}`);

      // Angle past TDC in the active direction of rotation (0..360 deg)
      const angle = (dirSign * (s.crankAngle - offsets[i]) + 3600) % 360;
      const strokeNorm = (1 - Math.cos((angle * Math.PI) / 180)) / 2; // 0 = TDC, 1 = BDC
      piston.style.top = `${2 + strokeNorm * 26}px`;

      const inPowerWindow = isMoving && angle >= 5 && angle <= 110;
      const airActive = (s.diMsvOpenFb || s.doSlowTurn) && inPowerWindow;
      const fuelActive = s.doFuelEnable && s.fuelIndex > 0 && angle >= 0 && angle <= 55;

      card.classList.remove('air-firing', 'fuel-firing');
      if (fuelActive) {
        card.classList.add('fuel-firing');
        badge.textContent = 'FUEL';
        if (svgCyl) svgCyl.setAttribute('fill', '#d97706');
      } else if (airActive) {
        card.classList.add('air-firing');
        badge.textContent = 'AIR';
        if (svgCyl) svgCyl.setAttribute('fill', '#0284c7');
      } else {
        badge.textContent = 'IDLE';
        if (svgCyl) svgCyl.setAttribute('fill', '#1e293b');
      }
    }
  }

  function updatePidSvg(s) {
    const airColor = s.airReceiverBar >= 15 ? '#38bdf8' : '#ef4444';
    const manifoldActive = s.diMsvOpenFb || s.doSlowTurn;

    document.getElementById('svg-comp-status').textContent = s.compressorRunning ? 'RUNNING (+AIR)' : 'STANDBY';
    document.getElementById('pipe-comp').setAttribute('stroke', s.compressorRunning ? '#10b981' : '#334155');
    document.getElementById('svg-pt01').textContent = s.commStatus === 'LOST' ? '??? bar' : `${s.airReceiverBar.toFixed(1)} bar`;
    document.getElementById('svg-pt02').textContent = s.commStatus === 'LOST' ? '??? bar' : `${s.controlAirBar.toFixed(1)} bar`;
    document.getElementById('pipe-air-in').setAttribute('stroke', airColor);
    document.getElementById('pipe-ctrl').setAttribute('stroke', s.controlAirBar >= 5 ? '#22d3ee' : '#ef4444');
    document.getElementById('pipe-pilot').setAttribute('stroke', s.doMsvOpen ? '#10b981' : '#475569');

    document.getElementById('svg-msv-state').textContent = s.diMsvOpenFb ? 'OPEN (100%)' : s.diMsvCloseFb ? 'CLOSED (0%)' : `MOVING (${s.msvPosition.toFixed(0)}%)`;
    document.getElementById('svg-msv-box').setAttribute('stroke', s.diMsvOpenFb ? '#10b981' : s.latchedFaults.some((f) => f.includes('MSV')) ? '#ef4444' : '#94a3b8');
    document.getElementById('led-msv-cls').setAttribute('fill', s.diMsvCloseFb ? '#10b981' : '#334155');
    document.getElementById('led-msv-opn').setAttribute('fill', s.diMsvOpenFb ? '#38bdf8' : '#334155');

    document.getElementById('svg-st-txt').textContent = s.doSlowTurn ? '慢轉旁通閥 OPEN' : '慢轉旁通閥 OFF';
    document.getElementById('svg-st-box').setAttribute('stroke', s.doSlowTurn ? '#38bdf8' : '#64748b');
    document.getElementById('pipe-slowturn').setAttribute('stroke', s.doSlowTurn ? '#38bdf8' : '#475569');

    document.getElementById('pipe-manifold-in').setAttribute('stroke', manifoldActive ? '#38bdf8' : '#475569');
    document.getElementById('pipe-cyl-header').setAttribute('stroke', manifoldActive ? '#38bdf8' : '#475569');

    document.getElementById('svg-ccu-status').textContent = `CCU: ${s.doFuelEnable ? 'FIVA 噴射中' : '待機'} | 燃油指數: ${s.fuelIndex.toFixed(1)}%`;
    document.getElementById('svg-eng-rpm').textContent = `${s.rpm.toFixed(1)} RPM (${s.activeDir})`;

    document.getElementById('svg-lo-val').textContent = `${s.lubeOilBar.toFixed(2)} bar`;
    document.getElementById('svg-lo-box').setAttribute('stroke', s.lubeOilBar >= 1.8 ? '#a78bfa' : '#ef4444');

    document.getElementById('svg-hps-val').textContent = `${s.hpsServoBar.toFixed(0)} bar`;
    document.getElementById('svg-hps-box').setAttribute('stroke', s.hpsServoBar >= 180 ? '#f59e0b' : '#ef4444');

    document.getElementById('svg-tg-val').textContent = s.turningGearEngaged ? '盤車機: 嚙合中!' : '盤車機: 脫開 (OK)';
    document.getElementById('svg-blw-val').textContent = `輔助風機: ${s.auxBlowerRunning ? 'ON' : 'OFF'}`;
    document.getElementById('svg-tg-box').setAttribute('stroke', !s.turningGearEngaged && s.auxBlowerRunning ? '#10b981' : '#ef4444');

    document.getElementById('svg-ecs-mode').textContent = `${s.station} / ${s.opMode}`;
    document.getElementById('svg-ecs-lock').textContent = s.startLockout ? 'START LOCKOUT' : s.latchedFaults.length > 0 ? 'FAULT LATCHED' : '鎖存: NORMAL';

    const sumEl = document.getElementById('svg-safety-summary');
    if (s.latchedFaults.length > 0 || s.startLockout) {
      sumEl.textContent = `安全連鎖動作：${s.subMsg}`;
      sumEl.setAttribute('fill', '#f87171');
    } else if (!s.permissives.allOk) {
      sumEl.textContent = `起動許可未就緒：${s.permissives.failedNames.join(' / ')}`;
      sumEl.setAttribute('fill', '#fbbf24');
    } else {
      sumEl.textContent = '全部起動許可就緒 — 可接受正車 / 倒車起動命令';
      sumEl.setAttribute('fill', '#10b981');
    }

    document.getElementById('svg-timer-summary').textContent =
      `T_VALVE_FB: ${s.tValveFb.toFixed(1)}s | T_START_WIN: ${s.tStartWindow.toFixed(1)}s | T_SLOW_TURN: ${s.tSlowTurn.toFixed(1)}s | C_START_FAIL: ${s.startFailCounter} / ${C.MAX_START_RETRIES}`;
  }

  function renderControlDesk(s) {
    document.querySelectorAll('[data-station]').forEach((b) => b.classList.toggle('active', b.dataset.station === s.station));
    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === s.opMode));

    dom.ctrlLockBadge.textContent = s.station === 'LOP' ? 'LOP LOCAL ACTIVE' : `${s.station} REMOTE`;
    dom.stationHint.textContent =
      s.station === 'LOP'
        ? '目前由機旁 LOP 現場控制 (Local)，所有駕駛台與集控室遠端車鐘命令皆被閉鎖。'
        : s.station === 'ECR'
          ? '目前由機艙集控室 ECR MOP 控制，可切換 AUTO 自動或 MANUAL 手動模式。'
          : '目前由駕駛台 Bridge 遠端遙控 (Remote)。';

    // Telegraph active & disable when LOP
    const remoteDisabled = s.station === 'LOP';
    document.querySelectorAll('.tele-btn').forEach((b) => {
      b.disabled = remoteDisabled;
      const isAct = b.dataset.dir === s.requestedDir && b.dataset.notch === s.telegraphNotch;
      b.classList.toggle('active', isAct);
    });

    // Manual buttons
    const manDisabled = s.opMode !== 'MANUAL';
    document.getElementById('btn-man-ahead').classList.toggle('active-dir', s.manualDirSelect === 'AHEAD');
    document.getElementById('btn-man-astern').classList.toggle('active-dir', s.manualDirSelect === 'ASTERN');
    document.getElementById('btn-man-slowturn').disabled = manDisabled;
    document.getElementById('btn-man-airstart').disabled = manDisabled;
    document.getElementById('btn-man-fuel').disabled = manDisabled;

    // E-stop visual
    const estopBtn = document.getElementById('btn-estop');
    estopBtn.textContent = s.eStopActive ? '釋放急停按鈕 (E-STOP ACTIVE)' : '緊急停機 (E-STOP)';

    // Aux buttons
    document.getElementById('btn-toggle-turning').textContent = s.turningGearEngaged ? '目前：嚙合 (點擊脫開)' : '目前：脫開 (點擊嚙合)';
    document.getElementById('btn-toggle-lo').textContent = s.lubeOilPumpOn ? '運轉中 (ON)' : '已停止 (OFF)';
    document.getElementById('btn-toggle-hps').textContent = s.hpsPumpOn ? '運轉中 (ON)' : '已停止 (OFF)';
    document.getElementById('btn-toggle-blower').textContent = s.auxBlowerRunning ? '運轉中 (ON)' : '已停止 (OFF)';
    document.getElementById('lbl-rng-air').textContent = s.airReceiverBar.toFixed(1);
    document.getElementById('lbl-rng-ctrl').textContent = s.controlAirBar.toFixed(1);

    // Permissive Matrix
    dom.permSummaryBadge.textContent = s.permissives.allOk ? 'ALL PERMISSIVES OK' : `${s.permissives.failedNames.length} FAILED`;
    dom.permSummaryBadge.className = 'badge ' + (s.permissives.allOk ? 'badge-ok' : 'badge-crit');

    dom.permissiveMatrix.innerHTML = s.permissives.list
      .map(
        (p) => `
        <div class="perm-item ${p.ok ? 'perm-ok' : 'perm-fail'}">
          <span class="perm-led"></span>
          <div class="perm-text">
            <strong>${p.id}: ${p.name}</strong>
            <small>${p.detail}</small>
          </div>
        </div>`
      )
      .join('');
  }

  function renderPlcTab(s) {
    const rungs = [
      {
        title: 'Rung 01: Start Permissive Composite (M_PERM_OK)',
        expr: '(!E_STOP) & (!TURN_GEAR) & (PT01≥15) & (PT02≥5) & (PT03≥1.8) & (HPS≥180) & (BLOWER) & (RPM≤2)',
        ok: s.permissives.allOk,
        fault: false
      },
      {
        title: 'Rung 02: Ahead / Astern XOR Interlock (M_DIR_VALID)',
        expr: 'DI_CMD_AHEAD XOR DI_CMD_ASTERN  (禁止同時成立)',
        ok: s.diAheadCmd !== s.diAsternCmd,
        fault: s.diAheadCmd && s.diAsternCmd
      },
      {
        title: 'Rung 03: Main Starting Valve Command (DO_MSV_OPEN)',
        expr: '(STEP == AIR_CRANKING || STEP == IGNITION) & (!FAULT_LATCH) & (!LOCKOUT)',
        ok: s.doMsvOpen,
        fault: false
      },
      {
        title: 'Rung 04: Fuel Injection Enable (DO_FUEL_ENABLE / FIVA)',
        expr: '(RPM ≥ 18.0) & (!FAULT_LATCH) & (HPS ≥ 180) & (MODE_OK)',
        ok: s.doFuelEnable,
        fault: false
      },
      {
        title: 'Rung 05: Safety Latch & Start Lockout (M_LOCKOUT)',
        expr: '(C_START_FAIL ≥ 3) | ESTOP | OVERSPEED | MSV_FAIL | SLOW_TURN_FAIL | SENSOR_FAULT',
        ok: s.latchedFaults.length === 0 && !s.startLockout,
        fault: s.latchedFaults.length > 0 || s.startLockout
      }
    ];

    dom.plcLadderView.innerHTML = rungs
      .map(
        (r) => `
        <div class="ladder-rung ${r.fault ? 'rung-fault' : r.ok ? 'rung-true' : ''}">
          <div class="rung-head">
            <span>${r.title}</span>
            <span class="badge ${r.fault ? 'badge-crit' : r.ok ? 'badge-ok' : 'badge-neutral'}">${r.fault ? 'FAULT' : r.ok ? 'TRUE (1)' : 'FALSE (0)'}</span>
          </div>
          <div class="rung-expr">${r.expr}</div>
        </div>`
      )
      .join('');

    const tcRows = [
      ['T_VALVE_FB', '主起動閥開/關回授逾時檢知', `${s.tValveFb.toFixed(1)}s / ${C.T_VALVE_FB_SET.toFixed(1)}s`, s.tValveFb > 0 ? 'TIMING' : 'IDLE'],
      ['T_SLOW_TURN', '起動前慢轉檢漏時間監測', `${s.tSlowTurn.toFixed(1)}s / ${C.T_SLOW_TURN_TIMEOUT.toFixed(1)}s`, s.doSlowTurn ? 'TIMING' : 'IDLE'],
      ['T_START_WIN', '單次起動時間窗 (逾時判定失敗)', `${s.tStartWindow.toFixed(1)}s / ${C.T_START_WINDOW_SET.toFixed(1)}s`, s.tStartWindow > 0 ? 'ACTIVE' : 'IDLE'],
      ['T_RETRY_DLY', '自動重複起動冷卻間隔', `${s.tRetryDelay.toFixed(1)}s / ${C.T_RETRY_DELAY_SET.toFixed(1)}s`, s.state === 'RETRY_WAIT' ? 'WAIT' : 'IDLE'],
      ['C_START_FAIL', '連續起動失敗計數 (達上限鎖定)', `${s.startFailCounter} / ${C.MAX_START_RETRIES}`, s.startLockout ? 'LOCKOUT' : 'OK'],
      ['C_TOTAL_STR', '主機累積成功起動次數', `${s.totalStarts} 次`, 'COUNT']
    ];

    dom.tcTableBody.innerHTML = tcRows
      .map(
        (r) => `
        <tr>
          <td class="mono"><strong>${r[0]}</strong></td>
          <td>${r[1]}</td>
          <td class="mono">${r[2]}</td>
          <td><span class="badge ${r[3] === 'LOCKOUT' ? 'badge-crit' : r[3] === 'TIMING' || r[3] === 'ACTIVE' ? 'badge-info' : 'badge-neutral'}">${r[3]}</span></td>
        </tr>`
      )
      .join('');

    const dios = [
      ['DO_MSV_OPEN', s.doMsvOpen ? '1 (ON)' : '0 (OFF)', s.doMsvOpen],
      ['DO_SLOW_TURN', s.doSlowTurn ? '1 (ON)' : '0 (OFF)', s.doSlowTurn],
      ['DI_MSV_OPEN_FB', s.diMsvOpenFb ? '1 (OPEN)' : '0', s.diMsvOpenFb],
      ['DI_MSV_CLOSE_FB', s.diMsvCloseFb ? '1 (CLOSED)' : '0', s.diMsvCloseFb],
      ['DI_CMD_AHEAD', s.diAheadCmd ? '1' : '0', s.diAheadCmd],
      ['DI_CMD_ASTERN', s.diAsternCmd ? '1' : '0', s.diAsternCmd]
    ];
    dom.dioStatusGrid.innerHTML = dios
      .map(
        (d) => `
        <div class="dio-chip">
          <span class="mono">${d[0]}</span>
          <strong class="mono" style="color:${d[2] ? '#34d399' : '#64748b'}">${d[1]}</strong>
        </div>`
      )
      .join('');

    // AD/DA Table
    dom.addaTableBody.innerHTML = s.adda
      .map(
        (ch) => `
        <tr>
          <td class="mono"><strong>${ch.ch}</strong></td>
          <td>${ch.name}</td>
          <td><span class="badge badge-neutral">${ch.type}</span></td>
          <td class="mono">${ch.range}</td>
          <td class="mono">${ch.signal}</td>
          <td class="mono">${ch.raw}</td>
          <td class="mono"><strong>${s.commStatus === 'LOST' ? 'STALE' : ch.pv}</strong></td>
          <td><span class="badge ${s.commStatus === 'LOST' || ch.quality !== 'GOOD' ? 'badge-crit' : 'badge-ok'}">${s.commStatus === 'LOST' ? 'BAD_COMM' : ch.quality}</span></td>
        </tr>`
      )
      .join('');
  }

  function renderAlarmsAndEvents(s) {
    if (s.alarms.length === 0) {
      dom.activeAlarmsBody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#64748b;">目前無作用中警報</td></tr>';
    } else {
      dom.activeAlarmsBody.innerHTML = s.alarms
        .map(
          (a) => `
          <tr>
            <td class="mono">${a.time}</td>
            <td class="mono"><strong>${a.code}</strong></td>
            <td><span class="badge ${a.severity === 'CRITICAL' ? 'badge-crit' : 'badge-warn'}">${a.severity}</span></td>
            <td>${a.message}</td>
            <td><span class="badge ${a.ack ? 'badge-neutral' : 'badge-crit'}">${a.ack ? 'ACKED' : 'UNACK'}</span></td>
          </tr>`
        )
        .join('');
    }

    dom.eventLogBody.innerHTML = s.eventLog
      .map(
        (e) => `
        <tr>
          <td class="mono">${e.time} (${e.simTime})</td>
          <td><span class="badge ${e.category === 'FAULT' ? 'badge-crit' : e.category === 'ALARM' || e.category === 'WARN' ? 'badge-warn' : e.category === 'SEQ' ? 'badge-info' : 'badge-neutral'}">${e.category}</span></td>
          <td>${e.text}</td>
        </tr>`
      )
      .join('');
  }

  function drawTrends(points) {
    const canvas = dom.trendCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const padL = 46;
    const padR = 46;
    const padT = 20;
    const padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#080e16';
    ctx.fillRect(0, 0, W, H);

    // Grid lines
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.font = '11px monospace';
    ctx.fillStyle = '#64748b';
    for (let i = 0; i <= 5; i++) {
      const y = padT + (plotH * i) / 5;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(W - padR, y);
      ctx.stroke();

      const rpmLbl = Math.round(100 - i * 20);
      const airLbl = (35 - i * 7).toFixed(0);
      ctx.fillText(`${rpmLbl}`, 8, y + 4);
      ctx.fillText(`${airLbl}b`, W - padR + 8, y + 4);
    }

    if (!points || points.length < 2) {
      ctx.fillStyle = '#64748b';
      ctx.font = '13px sans-serif';
      ctx.fillText('等待數據採集中...', W / 2 - 60, H / 2);
      return;
    }

    const maxPoints = 600;
    const plotSeries = (getter, maxVal, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const offset = maxPoints - points.length;
      points.forEach((pt, idx) => {
        const x = padL + ((offset + idx) / (maxPoints - 1)) * plotW;
        const norm = Math.max(0, Math.min(1, getter(pt) / maxVal));
        const y = padT + plotH * (1 - norm);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };

    plotSeries((p) => p.lo, 5.0, '#a78bfa');
    plotSeries((p) => p.air, 35.0, '#f59e0b');
    plotSeries((p) => p.fuel, 100.0, '#10b981');
    plotSeries((p) => p.rpm, 100.0, '#38bdf8');
  }

  // Expose helper actions for inline buttons
  global.appUI = {
    model,
    ackAllAlarms() {
      model.ackAllAlarms();
      render();
    },
    manualReset() {
      const res = model.manualReset();
      if (!res.ok) {
        alert('無法復歸！請先排除以下故障條件：\n• ' + res.blockers.join('\n• '));
      }
      render();
    },
    toggleCommLoss() {
      model.commLost = false;
      document.getElementById('chk-comm-loss').checked = false;
      model.logEvent('INFO', 'ECS / PLC 通訊恢復連線');
      render();
    }
  };

  initStaticViews();
  bindEvents();
  render();

  setInterval(() => {
    model.step();
    render();
  }, 100);
})(window);
