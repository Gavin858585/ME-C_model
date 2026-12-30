/**
 * Everllence (MAN B&W) 6G70ME-C10.5
 * Starting Air System & ECS / PLC Simulation Model
 * Scan cycle dt = 0.1s (100ms)
 */

(function (global) {
  'use strict';

  const CONSTANTS = {
    DT: 0.1,
    // Pressures (bar)
    AIR_NOMINAL: 30.0,
    AIR_MAX: 34.0,
    AIR_LOW_WARN: 25.0,
    AIR_PERMISSIVE_MIN: 15.0,
    CTRL_AIR_NOMINAL: 7.0,
    CTRL_AIR_LOW_WARN: 5.5,
    CTRL_AIR_PERMISSIVE_MIN: 5.0,
    LO_NOMINAL: 2.8,
    LO_PERMISSIVE_MIN: 1.8,
    LO_SHUTDOWN: 1.2,
    HPS_NOMINAL: 280.0,
    HPS_PERMISSIVE_MIN: 180.0,

    // Speeds (RPM)
    SLOW_TURN_RPM: 9.0,
    FIRING_RPM: 18.0,
    RUNNING_RPM: 28.0,
    REVERSING_MAX_RPM: 2.0,
    OVERSPEED_RPM: 95.0,

    // Timers (seconds)
    T_VALVE_FB_SET: 3.0,
    T_SLOW_TURN_PASS: 3.5,
    T_SLOW_TURN_TIMEOUT: 6.0,
    T_START_WINDOW_SET: 8.0,
    T_RUN_CONFIRM_SET: 1.0,
    T_RETRY_DELAY_SET: 3.0,

    // Counters
    MAX_START_RETRIES: 3,

    // ME-C 6-cylinder physical crank throws (TDC offset angles in deg)
    // Ahead rotation (+crankAngle): 1 -> 5 -> 3 -> 6 -> 2 -> 4
    // Astern rotation (-crankAngle): 1 -> 4 -> 2 -> 6 -> 3 -> 5
    FIRING_ORDER_AHEAD: [1, 5, 3, 6, 2, 4],
    FIRING_ORDER_ASTERN: [1, 4, 2, 6, 3, 5],
    CYL_CRANK_OFFSET: { 1: 0, 5: 60, 3: 120, 6: 180, 2: 240, 4: 300 }
  };

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function formatTime(date) {
    const h = String(date.getHours()).padStart(2, '0');
    const m = String(date.getMinutes()).padStart(2, '0');
    const s = String(date.getSeconds()).padStart(2, '0');
    const ms = String(Math.floor(date.getMilliseconds() / 100));
    return `${h}:${m}:${s}.${ms}`;
  }

  class MECStartModel {
    constructor() {
      this.reset();
    }

    reset() {
      this.simTime = 0;
      this.paused = false;
      this.commLost = false;

      // Control Station & Mode
      this.station = 'BRIDGE'; // BRIDGE | ECR | LOP
      this.opMode = 'AUTO';    // AUTO | MANUAL
      this.requestedDir = 'STOP'; // AHEAD | ASTERN | STOP
      this.activeDir = 'STOP';    // Current engaging direction
      this.telegraphNotch = 'STOP';
      this.targetRpm = 0;
      this.manualDirSelect = 'AHEAD';

      // Plant Process Variables
      this.airReceiverBar = 30.0;
      this.controlAirBar = 7.0;
      this.lubeOilBar = 2.8;
      this.hpsServoBar = 280.0;
      this.scavengeAirBar = 0.48;

      // Auxiliaries & Switches
      this.autoCompressor = true;
      this.compressorRunning = false;
      this.turningGearEngaged = false;
      this.lubeOilPumpOn = true;
      this.hpsPumpOn = true;
      this.auxBlowerRunning = true;
      this.coldEngineSlowTurnReq = true;
      this.slowTurnDone = false;
      this.eStopActive = false;

      // Engine Mechanics
      this.rpm = 0.0;
      this.crankAngle = 0.0;
      this.fuelIndex = 0.0;
      this.engineRunning = false;

      // Main Starting Valve & Digital I/O
      this.doMsvOpen = false;
      this.doSlowTurn = false;
      this.doFuelEnable = false;
      this.msvPosition = 0.0; // 0 = closed, 100 = open
      this.diMsvOpenFb = false;
      this.diMsvCloseFb = true;
      this.diAheadCmd = false;
      this.diAsternCmd = false;

      // PLC Sequence State Machine
      // IDLE | PERMISSIVE_CHECK | REVERSING_STOP | SLOW_TURNING | AIR_CRANKING | IGNITION | RUNNING | RETRY_WAIT | LOCKOUT | FAULT_STOP
      this.state = 'IDLE';
      this.stepNum = 0;
      this.subMsg = '待機中，等待起動命令';
      this.autoSeqActive = false;

      // Timers (elapsed seconds)
      this.tValveFb = 0.0;
      this.tSlowTurn = 0.0;
      this.tStartWindow = 0.0;
      this.tRunConfirm = 0.0;
      this.tRetryDelay = 0.0;

      // Counters
      this.startFailCounter = 0;
      this.totalStarts = 0;

      // Latches & Lockout
      this.startLockout = false;
      this.latchedFaults = new Set(); // e.g. ESTOP, OVERSPEED, MSV_OPEN_FAIL, MSV_CLOSE_FAIL, SLOW_TURN_FAIL, DIR_CONFLICT, SENSOR_FAULT, LO_SHUTDOWN, START_LOCKOUT

      // Fault Injection Flags
      this.faults = {
        msvStuckClosed: false,
        msvStuckOpen: false,
        noIgnition: false,
        hydraulicLock: false,
        dirConflict: false,
        sensorWireBreak: false,
        overspeedTest: false
      };

      // Alarms & Event Log
      this.alarms = {}; // code -> { code, severity, message, time, ack, active, seq }
      this._alarmSeq = 0;
      this.eventLog = [];
      this.trendData = []; // array of snapshots up to 600 points (60s @ 100ms)

      this.logEvent('INFO', '系統初始化完成：Everllence 6G70ME-C10.5 準備就緒');
      this.lastValidSnapshot = this._buildSnapshot();
    }

    logEvent(category, text) {
      const entry = {
        time: formatTime(new Date()),
        simTime: this.simTime.toFixed(1) + 's',
        category,
        text
      };
      this.eventLog.unshift(entry);
      if (this.eventLog.length > 250) {
        this.eventLog.pop();
      }
    }

    raiseAlarm(code, severity, message, forceNotify = false) {
      const existing = this.alarms[code];
      if (!existing || !existing.active || (forceNotify && existing.message !== message)) {
        this.alarms[code] = {
          code,
          severity, // CRITICAL | WARNING
          message,
          time: formatTime(new Date()),
          ack: false,
          active: true,
          seq: ++this._alarmSeq
        };
        this.logEvent(severity === 'CRITICAL' ? 'FAULT' : 'ALARM', `[${code}] ${message}`);
      } else {
        existing.message = message;
        existing.severity = severity;
      }
    }

    clearAlarmIfNotLatched(code) {
      if (this.alarms[code] && this.alarms[code].active) {
        this.alarms[code].active = false;
        this.logEvent('INFO', `[${code}] 警報條件已恢復`);
      }
    }

    ackAllAlarms() {
      let count = 0;
      Object.values(this.alarms).forEach((a) => {
        if (a.active && !a.ack) {
          a.ack = true;
          count++;
        }
      });
      if (count > 0) {
        this.logEvent('OP', `操作員已確認 (ACK) ${count} 筆作用中警報`);
      }
    }

    setStation(newStation) {
      if (this.station === newStation) return;
      this.station = newStation;
      if (newStation === 'LOP') {
        this.opMode = 'MANUAL';
        this.logEvent('OP', '控制權切換至 [LOP 機旁操作箱 (Local)] — 駕駛台與集控室遠端命令已閉鎖');
      } else if (newStation === 'ECR') {
        this.logEvent('OP', '控制權切換至 [ECR 機艙集控室 MOP]');
      } else {
        this.logEvent('OP', '控制權切換至 [BRIDGE 駕駛台遠端控制]');
      }
    }

    setOpMode(mode) {
      if (this.station === 'LOP' && mode === 'AUTO') {
        this.logEvent('WARN', 'LOP 機旁操作模式僅支援手動分段控制 (MANUAL)');
        return;
      }
      if (this.opMode !== mode) {
        this.opMode = mode;
        this.logEvent('OP', `控制模式切換為 ${mode}`);
      }
    }

    issueTelegraph(dir, notch, rpmTarget, sourceStation) {
      // Station permission check
      if (this.station === 'LOP') {
        this.logEvent('WARN', `遠端車鐘命令被拒絕：目前控制權在 LOP (Local Control Active)`);
        return;
      }
      if (sourceStation && sourceStation !== this.station && this.station === 'ECR' && sourceStation === 'BRIDGE') {
        this.logEvent('WARN', `駕駛台車鐘命令被拒絕：目前控制權在 ECR`);
        return;
      }

      this.requestedDir = dir;
      this.telegraphNotch = notch;
      this.targetRpm = rpmTarget;

      if (dir === 'STOP') {
        this.logEvent('OP', `車鐘下令 STOP ENGINE`);
        this.stopEngine('操作員下令停機 (STOP)');
        return;
      }

      this.logEvent('OP', `車鐘命令：${dir} (${notch}, 目標 ${rpmTarget} RPM)`);

      if (this.opMode === 'AUTO') {
        const isSpinning = this.rpm > CONSTANTS.REVERSING_MAX_RPM;
        const isStartingSameDir =
          this.activeDir === dir &&
          ['PERMISSIVE_CHECK', 'SLOW_TURNING', 'AIR_CRANKING', 'IGNITION', 'RUNNING'].includes(this.state);

        if (isStartingSameDir) {
          // Same direction already running or starting: just update speed setpoint
          this.subMsg =
            this.state === 'RUNNING'
              ? `運轉調速中：目標 ${rpmTarget} RPM (${dir})`
              : `${this.subMsg} (目標調為 ${rpmTarget} RPM)`;
        } else if (isSpinning) {
          // Must wait until engine speed drops <= 2.0 RPM before reversing or restarting air crank
          const prevDir = this.activeDir !== 'STOP' ? this.activeDir : dir;
          this.state = 'REVERSING_STOP';
          this.stepNum = 1;
          this.engineRunning = false;
          this.autoSeqActive = true;
          this.doFuelEnable = false;
          this.doMsvOpen = false;
          this.doSlowTurn = false;
          this.fuelIndex = 0;
          this.subMsg =
            prevDir !== dir
              ? `換向減速互鎖：等待主機轉速降至 ≤ ${CONSTANTS.REVERSING_MAX_RPM} RPM (${prevDir} → ${dir})`
              : `停機減速中：等待主機轉速降至 ≤ ${CONSTANTS.REVERSING_MAX_RPM} RPM 後重新起動`;
          this.logEvent('SEQ', `偵測到 ${prevDir} → ${dir} 命令（目前 ${this.rpm.toFixed(1)} RPM），等待轉速降至 ≤ ${CONSTANTS.REVERSING_MAX_RPM} RPM`);
        } else {
          // Engine stopped (<= 2.0 RPM): Fresh Auto Start
          this.activeDir = dir;
          this.startAutoSequence();
        }
      } else {
        this.manualDirSelect = dir;
        if (this.rpm <= CONSTANTS.REVERSING_MAX_RPM) {
          this.activeDir = dir;
        }
      }
    }

    startAutoSequence() {
      if (this.startLockout || this.latchedFaults.size > 0) {
        this.state = this.startLockout ? 'LOCKOUT' : 'FAULT_STOP';
        this.stepNum = 9;
        this.subMsg = '起動禁止：存在未復歸故障或起動鎖定 (Lockout)';
        this.logEvent('WARN', '起動請求遭拒：存在鎖存故障或 Start Lockout');
        return;
      }
      this.doMsvOpen = false;
      this.doSlowTurn = false;
      this.doFuelEnable = false;
      this.fuelIndex = 0;
      this.autoSeqActive = true;
      this.state = 'PERMISSIVE_CHECK';
      this.stepNum = 1;
      this.tStartWindow = 0;
      this.tSlowTurn = 0;
      this.tRunConfirm = 0;
      this.subMsg = '檢查起動許可 (Start Permissives)...';
      this.logEvent('SEQ', `啟動 AUTO 起動順序 (${this.activeDir})`);
    }

    stopEngine(reason) {
      this.autoSeqActive = false;
      this.engineRunning = false;
      this.doFuelEnable = false;
      this.doMsvOpen = false;
      this.doSlowTurn = false;
      this.fuelIndex = 0;
      this.targetRpm = 0;
      if (this.latchedFaults.size === 0 && !this.startLockout) {
        this.state = 'IDLE';
        this.stepNum = 0;
        this.subMsg = reason || '已停機待機';
      }
    }

    // Manual & LOP pushbuttons
    manualSelectDir(dir) {
      this.manualDirSelect = dir;
      this.requestedDir = dir;
      if (this.rpm <= CONSTANTS.REVERSING_MAX_RPM) {
        this.activeDir = dir;
      }
      this.logEvent('OP', `手動選擇方向：${dir}`);
    }

    manualSlowTurn() {
      if (this.opMode !== 'MANUAL') {
        this.logEvent('WARN', '請先切換至 MANUAL 或 LOP 模式執行手動慢轉');
        return;
      }
      const perms = this.evaluatePermissives();
      if (!perms.allOk) {
        this.logEvent('WARN', `手動慢轉被許可條件阻擋：${perms.failedNames.join(', ')}`);
        return;
      }
      this.activeDir = this.manualDirSelect;
      this.state = 'SLOW_TURNING';
      this.stepNum = 2;
      this.tSlowTurn = 0;
      this.doSlowTurn = true;
      this.doMsvOpen = false;
      this.subMsg = '手動慢轉檢漏進行中...';
      this.logEvent('OP', '操作員執行手動慢轉 (Manual Slow Turn)');
    }

    manualAirStart() {
      if (this.opMode !== 'MANUAL') {
        this.logEvent('WARN', '請先切換至 MANUAL 或 LOP 模式執行手動空氣起動');
        return;
      }
      if (this.rpm > CONSTANTS.REVERSING_MAX_RPM && this.activeDir !== this.manualDirSelect) {
        this.logEvent('FAULT', `方向換向互鎖拒絕：目前轉速 ${this.rpm.toFixed(1)} RPM，須停機後才可換向`);
        return;
      }
      this.activeDir = this.manualDirSelect;
      const perms = this.evaluatePermissives(true); // allow cranking check
      if (!perms.allOk) {
        this.logEvent('WARN', `手動空氣起動被阻擋：${perms.failedNames.join(', ')}`);
        return;
      }
      this.doSlowTurn = false;
      this.doMsvOpen = true;
      this.state = 'AIR_CRANKING';
      this.stepNum = 3;
      this.tStartWindow = 0;
      this.subMsg = '手動開啟主起動閥供氣轉動中...';
      this.logEvent('OP', `操作員手動開啟主起動閥 (${this.activeDir})`);
    }

    manualFuelEnable() {
      if (this.opMode !== 'MANUAL') return;
      if (this.latchedFaults.size > 0 || this.startLockout) {
        this.logEvent('WARN', '存在故障鎖存，禁止手動供油');
        return;
      }
      if (this.rpm < CONSTANTS.FIRING_RPM) {
        this.logEvent('WARN', `轉速 ${this.rpm.toFixed(1)} RPM 尚低於點火轉速 (${CONSTANTS.FIRING_RPM} RPM)`);
        return;
      }
      this.doFuelEnable = true;
      this.targetRpm = this.targetRpm > 30 ? this.targetRpm : 48;
      this.state = 'IGNITION';
      this.stepNum = 4;
      this.subMsg = '手動致能燃油噴射 (FIVA On)';
      this.logEvent('OP', '操作員手動致能供油');
    }

    triggerEStop() {
      this.eStopActive = !this.eStopActive;
      if (this.eStopActive) {
        this.latchFault('ESTOP', 'CRITICAL', '緊急停機 (E-STOP) 已按下 — 切斷主起動閥與燃油噴射');
        this.logEvent('FAULT', '操作員觸發緊急停機 (E-STOP)');
      } else {
        this.logEvent('OP', 'E-STOP 按鈕已旋出復歸，請執行人工 Reset 以解除鎖存');
      }
    }

    manualReset() {
      // Check if physical root causes are still active
      const blockers = [];
      if (this.eStopActive) blockers.push('E-STOP 尚未釋放');
      if (this.faults.msvStuckClosed) blockers.push('主起動閥開閥卡滯故障未排除');
      if (this.faults.msvStuckOpen) blockers.push('主起動閥關閥卡滯故障未排除');
      if (this.faults.hydraulicLock) blockers.push('氣缸液壓鎖死故障未排除');
      if (this.faults.dirConflict) blockers.push('正倒車雙訊號衝突未排除');
      if (this.faults.sensorWireBreak) blockers.push('PT-01 感測器斷線未修復');
      if (this.faults.overspeedTest || this.rpm >= CONSTANTS.OVERSPEED_RPM) blockers.push('超速故障未排除');
      if (this.lubeOilBar < CONSTANTS.LO_SHUTDOWN) blockers.push('滑油壓力仍低於跳脫值');

      if (blockers.length > 0) {
        this.logEvent('WARN', `人工復歸失敗：${blockers.join('、')}`);
        return { ok: false, blockers };
      }

      this.latchedFaults.clear();
      this.startLockout = false;
      this.startFailCounter = 0;
      this.tValveFb = 0;
      this.tStartWindow = 0;
      this.tSlowTurn = 0;
      this.tRetryDelay = 0;

      Object.keys(this.alarms).forEach((k) => {
        if (this.alarms[k].active) {
          this.alarms[k].active = false;
        }
      });

      this.state = 'IDLE';
      this.stepNum = 0;
      this.subMsg = '故障已人工復歸，系統待機就緒';
      this.logEvent('OP', '執行人工復歸 (Manual Reset) 成功：鎖存狀態與失敗計數器已歸零');
      return { ok: true, blockers: [] };
    }

    latchFault(code, severity, message) {
      this.latchedFaults.add(code);
      this.autoSeqActive = false;
      this.doMsvOpen = false;
      this.doSlowTurn = false;
      this.doFuelEnable = false;
      this.fuelIndex = 0;
      this.state = code === 'START_LOCKOUT' ? 'LOCKOUT' : 'FAULT_STOP';
      this.stepNum = 9;
      this.subMsg = message;
      this.raiseAlarm(code, severity, message);
    }

    evaluatePermissives(allowDuringCrank = false) {
      // Evaluate Direction Signals
      if (this.faults.dirConflict) {
        this.diAheadCmd = true;
        this.diAsternCmd = true;
      } else {
        const dirRef = this.activeDir !== 'STOP' ? this.activeDir : this.requestedDir;
        this.diAheadCmd = dirRef === 'AHEAD';
        this.diAsternCmd = dirRef === 'ASTERN';
      }

      const dirXorOk = (this.diAheadCmd !== this.diAsternCmd); // strictly one true
      const airSensorOk = !this.faults.sensorWireBreak;
      const engineStoppedOk = allowDuringCrank || (this.rpm <= CONSTANTS.REVERSING_MAX_RPM);

      const list = [
        {
          id: 'P1',
          name: '急停回路正常 (E-Stop OK)',
          ok: !this.eStopActive,
          detail: this.eStopActive ? 'E-STOP 觸發中' : 'NC 回路正常'
        },
        {
          id: 'P2',
          name: '盤車機已脫開 (Turning Gear)',
          ok: !this.turningGearEngaged,
          detail: this.turningGearEngaged ? '盤車機嚙合中 (禁止起動)' : '限位開關確認脫開'
        },
        {
          id: 'P3',
          name: '起動空氣壓力足夠 (≥ 15 bar)',
          ok: airSensorOk && this.airReceiverBar >= CONSTANTS.AIR_PERMISSIVE_MIN,
          detail: !airSensorOk ? 'PT-01 感測器斷線' : `${this.airReceiverBar.toFixed(1)} bar`
        },
        {
          id: 'P4',
          name: '控制空氣壓力足夠 (≥ 5.0 bar)',
          ok: this.controlAirBar >= CONSTANTS.CTRL_AIR_PERMISSIVE_MIN,
          detail: `${this.controlAirBar.toFixed(1)} bar`
        },
        {
          id: 'P5',
          name: '主機滑油壓力許可 (≥ 1.8 bar)',
          ok: this.lubeOilBar >= CONSTANTS.LO_PERMISSIVE_MIN,
          detail: `${this.lubeOilBar.toFixed(2)} bar`
        },
        {
          id: 'P6',
          name: 'HPS 伺服油與掃氣風機就緒',
          ok: this.hpsServoBar >= CONSTANTS.HPS_PERMISSIVE_MIN && this.auxBlowerRunning,
          detail: `HPS ${this.hpsServoBar.toFixed(0)} bar / 風機 ${this.auxBlowerRunning ? 'ON' : 'OFF'}`
        },
        {
          id: 'P7',
          name: '主機停止 / 換向條件成立',
          ok: engineStoppedOk,
          detail: `目前轉速 ${this.rpm.toFixed(1)} RPM`
        },
        {
          id: 'P8',
          name: '方向有效且無重大故障/鎖定',
          ok: dirXorOk && this.latchedFaults.size === 0 && !this.startLockout,
          detail: !dirXorOk ? '方向無效或雙向衝突' : (this.startLockout ? 'Start Lockout 鎖定中' : (this.latchedFaults.size > 0 ? '存在故障鎖存' : `方向 ${this.activeDir}`))
        }
      ];

      const failedNames = list.filter((p) => !p.ok).map((p) => p.name);
      return {
        list,
        allOk: failedNames.length === 0,
        failedNames
      };
    }

    step() {
      if (this.paused) return;
      const dt = CONSTANTS.DT;
      this.simTime += dt;

      // 1. Auxiliary Plants & Air Receiver Physics
      if (this.autoCompressor) {
        if (this.airReceiverBar < 26.0) this.compressorRunning = true;
        if (this.airReceiverBar >= CONSTANTS.AIR_NOMINAL) this.compressorRunning = false;
      }
      if (this.compressorRunning) {
        this.airReceiverBar = clamp(this.airReceiverBar + 0.75 * dt, 0, CONSTANTS.AIR_MAX);
      }

      // Lube oil, HPS, Control air tracking
      const targetLo = this.lubeOilPumpOn ? CONSTANTS.LO_NOMINAL : 0.3;
      this.lubeOilBar += (targetLo - this.lubeOilBar) * 0.25;

      const targetHps = this.hpsPumpOn ? CONSTANTS.HPS_NOMINAL : 15.0;
      this.hpsServoBar += (targetHps - this.hpsServoBar) * 0.25;

      if (this.airReceiverBar < this.controlAirBar) {
        this.controlAirBar = clamp(this.airReceiverBar, 0, 10);
      }

      // 2. Continuous Safety Monitoring & Alarm Thresholds
      if (this.faults.dirConflict) {
        this.latchFault('DIR_CONFLICT', 'CRITICAL', '方向互鎖異常：正車 (Ahead) 與倒車 (Astern) 命令同時成立');
      }

      if (this.faults.sensorWireBreak) {
        this.latchFault('SENSOR_FAULT', 'CRITICAL', '關鍵感測器故障：PT-01 起動空氣壓力 4-20mA 斷線 (< 3.6 mA)');
      }

      if (this.turningGearEngaged && (this.rpm > 0.5 || this.doMsvOpen || this.doSlowTurn)) {
        this.latchFault('TURNING_GEAR_TRIP', 'CRITICAL', '盤車機嚙合互鎖跳脫：禁止於轉動狀態下嚙合盤車機');
      }

      if (this.lubeOilBar < CONSTANTS.LO_SHUTDOWN) {
        this.latchFault('LO_SHUTDOWN', 'CRITICAL', `滑油壓力過低跳脫 (${this.lubeOilBar.toFixed(2)} < 1.2 bar)`);
      }

      // Starting air pressure alarms
      if (!this.faults.sensorWireBreak) {
        if (this.airReceiverBar < CONSTANTS.AIR_PERMISSIVE_MIN) {
          this.raiseAlarm('LOW_AIR_BLOCK', 'CRITICAL', `起動空氣壓力極低 (${this.airReceiverBar.toFixed(1)} bar < 15.0 bar)，禁止自動起動！`);
          this.clearAlarmIfNotLatched('LOW_AIR_WARN');
        } else if (this.airReceiverBar < CONSTANTS.AIR_LOW_WARN) {
          this.clearAlarmIfNotLatched('LOW_AIR_BLOCK');
          this.raiseAlarm('LOW_AIR_WARN', 'WARNING', `起動空氣壓力偏低警告 (${this.airReceiverBar.toFixed(1)} bar < 25.0 bar)，請確認空壓機補氣`);
        } else {
          this.clearAlarmIfNotLatched('LOW_AIR_WARN');
          this.clearAlarmIfNotLatched('LOW_AIR_BLOCK');
        }
      }

      if (this.controlAirBar < CONSTANTS.CTRL_AIR_LOW_WARN) {
        this.raiseAlarm('LOW_CTRL_AIR', 'WARNING', `控制空氣壓力偏低 (${this.controlAirBar.toFixed(1)} bar < 5.5 bar)`);
      } else {
        this.clearAlarmIfNotLatched('LOW_CTRL_AIR');
      }

      // Overspeed Trip
      if (this.rpm >= CONSTANTS.OVERSPEED_RPM) {
        this.latchFault('OVERSPEED_TRIP', 'CRITICAL', `主機超速跳脫 (Overspeed Trip: ${this.rpm.toFixed(1)} RPM ≥ 95 RPM)`);
      }

      // 3. Main Starting Valve Physical Travel & Feedback Timer (T_VALVE_FB)
      const hasCtrlAir = this.controlAirBar >= CONSTANTS.CTRL_AIR_PERMISSIVE_MIN;
      if (this.doMsvOpen && hasCtrlAir && !this.faults.msvStuckClosed) {
        this.msvPosition = clamp(this.msvPosition + 125 * dt, 0, 100);
      } else if (!this.doMsvOpen && !this.faults.msvStuckOpen) {
        this.msvPosition = clamp(this.msvPosition - 125 * dt, 0, 100);
      }

      this.diMsvOpenFb = this.msvPosition >= 95;
      this.diMsvCloseFb = this.msvPosition <= 5;

      if (this.doMsvOpen && !this.diMsvOpenFb) {
        this.tValveFb += dt;
        if (this.tValveFb >= CONSTANTS.T_VALVE_FB_SET) {
          this.latchFault('MSV_OPEN_FAIL', 'CRITICAL', '主起動閥開啟失敗 (Valve Open Failure：超過 3.0s 未獲開閥回授)');
        }
      } else if (!this.doMsvOpen && !this.diMsvCloseFb) {
        this.tValveFb += dt;
        if (this.tValveFb >= CONSTANTS.T_VALVE_FB_SET) {
          this.latchFault('MSV_CLOSE_FAIL', 'CRITICAL', '主起動閥關閉失敗 (Valve Close Failure：超過 3.0s 未獲關閥回授)');
        }
      } else {
        this.tValveFb = 0;
      }

      // 4. PLC / ECS Sequence State Machine
      const perms = this.evaluatePermissives(
        this.state === 'AIR_CRANKING' || this.state === 'IGNITION' || this.state === 'SLOW_TURNING'
      );

      switch (this.state) {
        case 'IDLE':
          this.stepNum = 0;
          break;

        case 'REVERSING_STOP':
          this.stepNum = 1;
          this.doFuelEnable = false;
          this.doMsvOpen = false;
          this.doSlowTurn = false;
          this.fuelIndex = 0;
          this.subMsg = `換向減速停機中 (${this.rpm.toFixed(1)} RPM → ≤ ${CONSTANTS.REVERSING_MAX_RPM} RPM)`;
          if (this.rpm <= CONSTANTS.REVERSING_MAX_RPM) {
            if (this.requestedDir === 'STOP') {
              this.state = 'IDLE';
              this.stepNum = 0;
              this.subMsg = '已減速停機待機';
            } else {
              this.activeDir = this.requestedDir;
              this.logEvent('SEQ', `主機轉速已降至 ≤ ${CONSTANTS.REVERSING_MAX_RPM} RPM，換向條件成立，開始 ${this.activeDir} 起動程序`);
              this.startAutoSequence();
            }
          }
          break;

        case 'PERMISSIVE_CHECK':
          this.stepNum = 1;
          if (!perms.allOk) {
            this.autoSeqActive = false;
            this.state = 'IDLE';
            this.stepNum = 0;
            this.subMsg = `起動許可未滿足：${perms.failedNames[0]}`;
            this.logEvent('WARN', `起動被許可條件阻擋：${perms.failedNames.join('；')}`);
          } else if (this.coldEngineSlowTurnReq && !this.slowTurnDone) {
            this.state = 'SLOW_TURNING';
            this.stepNum = 2;
            this.tSlowTurn = 0;
            this.doSlowTurn = true;
            this.subMsg = '執行起動前慢轉檢漏 (Slow Turning ~9 RPM)';
            this.logEvent('SEQ', '起動許可通過，啟動慢轉檢漏程序 (Slow Turning)');
          } else {
            this.state = 'AIR_CRANKING';
            this.stepNum = 3;
            this.tStartWindow = 0;
            this.doMsvOpen = true;
            this.subMsg = '開啟主起動閥，30 bar 空氣驅動曲軸加速';
            this.logEvent('SEQ', '起動許可通過，下令開啟主起動閥 (MSV Open)');
          }
          break;

        case 'SLOW_TURNING':
          this.stepNum = 2;
          this.tSlowTurn += dt;
          if (this.faults.hydraulicLock) {
            if (this.tSlowTurn >= CONSTANTS.T_SLOW_TURN_TIMEOUT) {
              this.latchFault('SLOW_TURN_FAIL', 'CRITICAL', '慢轉檢漏失敗 (Slow Turn Fail)：轉速異常停滯，疑似氣缸液壓鎖死！');
            }
          } else if (this.tSlowTurn >= CONSTANTS.T_SLOW_TURN_PASS && this.rpm >= 6.0) {
            this.doSlowTurn = false;
            this.slowTurnDone = true;
            this.logEvent('SEQ', '慢轉檢漏成功 (無液壓鎖死)，進入主起動供氣');
            if (this.autoSeqActive) {
              this.state = 'AIR_CRANKING';
              this.stepNum = 3;
              this.tStartWindow = 0;
              this.doMsvOpen = true;
              this.subMsg = '慢轉通過，開啟主起動閥供氣';
            } else {
              this.state = 'IDLE';
              this.stepNum = 0;
              this.subMsg = '手動慢轉完成，待機中';
            }
          }
          break;

        case 'AIR_CRANKING':
          this.stepNum = 3;
          this.tStartWindow += dt;
          if (this.rpm >= CONSTANTS.FIRING_RPM && !this.faults.noIgnition) {
            if (this.autoSeqActive) {
              this.state = 'IGNITION';
              this.stepNum = 4;
              this.doFuelEnable = true;
              this.tRunConfirm = 0;
              this.subMsg = `達點火轉速 (${this.rpm.toFixed(1)} RPM)，CCU 致能 FIVA 噴油點火`;
              this.logEvent('SEQ', `轉速達 ${CONSTANTS.FIRING_RPM} RPM，開始燃油噴射點火`);
            } else {
              this.subMsg = `手動供氣已達點火轉速 (${this.rpm.toFixed(1)} RPM)，請點擊「致能供油」`;
            }
          } else if (this.tStartWindow >= CONSTANTS.T_START_WINDOW_SET) {
            this._handleStartAttemptFailure('起動時間窗 (8.0s) 逾時，主機未能成功點火進入運轉');
          }
          break;

        case 'IGNITION':
          this.stepNum = 4;
          this.tStartWindow += dt;
          if (this.faults.noIgnition) {
            this.doFuelEnable = false;
          }
          if (this.rpm >= CONSTANTS.RUNNING_RPM && this.doFuelEnable && !this.faults.noIgnition) {
            this.tRunConfirm += dt;
            if (this.tRunConfirm >= CONSTANTS.T_RUN_CONFIRM_SET) {
              this.doMsvOpen = false; // Cut off starting air!
              this.engineRunning = true;
              this.state = 'RUNNING';
              this.stepNum = 5;
              this.startFailCounter = 0;
              this.totalStarts += 1;
              this.coldEngineSlowTurnReq = false;
              this.clearAlarmIfNotLatched('REPEATED_START');
              this.subMsg = `起動成功！已切斷起動空氣，進入 ${this.activeDir} 運轉`;
              this.logEvent('SEQ', `主機起動成功 (${this.activeDir})，已自動關閉主起動閥切斷起動空氣`);
            }
          } else if (this.tStartWindow >= CONSTANTS.T_START_WINDOW_SET) {
            this._handleStartAttemptFailure('點火後未達穩定運轉轉速，起動逾時失敗');
          }
          break;

        case 'RUNNING':
          this.stepNum = 5;
          if (!this.doFuelEnable || this.requestedDir === 'STOP') {
            this.engineRunning = false;
            this.state = 'IDLE';
            this.stepNum = 0;
          }
          break;

        case 'RETRY_WAIT':
          this.stepNum = 1;
          this.tRetryDelay += dt;
          const remWait = Math.max(0, CONSTANTS.T_RETRY_DELAY_SET - this.tRetryDelay);
          this.subMsg =
            remWait > 0
              ? `起動失敗重試冷卻中 (${remWait.toFixed(1)}s)... 第 ${this.startFailCounter}/3 次`
              : `等待轉速降至 ≤ ${CONSTANTS.REVERSING_MAX_RPM} RPM 後執行第 ${this.startFailCounter + 1} 次重試 (${this.rpm.toFixed(1)} RPM)`;
          if (this.tRetryDelay >= CONSTANTS.T_RETRY_DELAY_SET && this.rpm <= CONSTANTS.REVERSING_MAX_RPM) {
            if (this.autoSeqActive && this.opMode === 'AUTO') {
              this.logEvent('SEQ', `執行第 ${this.startFailCounter + 1} 次自動重複起動 (Repeated Start)`);
              this.startAutoSequence();
            } else {
              this.state = 'IDLE';
              this.stepNum = 0;
            }
          }
          break;

        case 'LOCKOUT':
        case 'FAULT_STOP':
          this.stepNum = 9;
          this.doMsvOpen = false;
          this.doSlowTurn = false;
          this.doFuelEnable = false;
          break;
      }

      // 5. Air Consumption & Engine RPM / Fuel Index Dynamics
      if (this.doSlowTurn && this.airReceiverBar > 1.0 && !this.faults.hydraulicLock) {
        this.airReceiverBar = clamp(this.airReceiverBar - 0.12 * dt, 0, CONSTANTS.AIR_MAX);
        this.rpm += (CONSTANTS.SLOW_TURN_RPM - this.rpm) * 0.35;
      } else if (this.diMsvOpenFb && this.airReceiverBar >= 5.0) {
        this.airReceiverBar = clamp(this.airReceiverBar - 0.65 * dt, 0, CONSTANTS.AIR_MAX);
        const airDriveAccel = (this.airReceiverBar / 30.0) * 5.2;
        if (this.rpm < 34) {
          this.rpm += airDriveAccel * dt;
        }
      }

      if (this.doFuelEnable && !this.faults.noIgnition && this.latchedFaults.size === 0) {
        const sp = this.targetRpm > 0 ? this.targetRpm : 48;
        const err = sp - this.rpm;
        this.fuelIndex = this.faults.overspeedTest ? 100 : clamp(18 + err * 1.4, 8, 100);
        const fuelTorque = (this.fuelIndex / 100.0) * 14.0;
        const drag = 0.08 * this.rpm;
        this.rpm = clamp(this.rpm + (fuelTorque - drag) * dt, 0, 115);
        this.scavengeAirBar = clamp(0.45 + (this.rpm / 90) * 2.4, 0, 3.2);
      } else {
        this.fuelIndex = 0;
        // Coast-down drag (compression & friction braking)
        if (!this.diMsvOpenFb && !this.doSlowTurn) {
          const coastRate = this.rpm > 10 ? 0.24 : 0.45;
          this.rpm = Math.max(0, this.rpm - (this.rpm * coastRate + 1.4) * dt);
        } else if (this.faults.hydraulicLock) {
          this.rpm = clamp(this.rpm, 0, 1.2);
        }
        this.scavengeAirBar = this.auxBlowerRunning ? 0.48 : 0.05;
      }

      if (this.rpm < 0.2 && !this.doMsvOpen && !this.doSlowTurn && !this.doFuelEnable) {
        this.rpm = 0;
        this.engineRunning = false;
      }

      // Crank angle integration
      const dirSign = this.activeDir === 'ASTERN' ? -1 : 1;
      const degPerSec = (this.rpm / 60.0) * 360.0;
      this.crankAngle = (this.crankAngle + dirSign * degPerSec * dt + 3600) % 360;

      // 6. Record Trend Sample
      this.trendData.push({
        t: this.simTime,
        rpm: this.rpm,
        air: this.airReceiverBar,
        fuel: this.fuelIndex,
        lo: this.lubeOilBar
      });
      if (this.trendData.length > 600) {
        this.trendData.shift();
      }

      // 7. Update Display Snapshot only if Comm is Online
      if (!this.commLost) {
        this.lastValidSnapshot = this._buildSnapshot();
      }
    }

    _handleStartAttemptFailure(reason) {
      this.doMsvOpen = false;
      this.doSlowTurn = false;
      this.doFuelEnable = false;
      this.fuelIndex = 0;
      this.startFailCounter += 1;

      if (this.startFailCounter >= CONSTANTS.MAX_START_RETRIES) {
        this.startLockout = true;
        if (this.alarms.REPEATED_START) {
          this.alarms.REPEATED_START.active = false;
        }
        this.latchFault(
          'START_LOCKOUT',
          'CRITICAL',
          `第 ${this.startFailCounter} 次起動失敗 — 達上限進入 START LOCKOUT 鎖定，避免耗盡起動空氣`
        );
      } else {
        this.raiseAlarm(
          'REPEATED_START',
          'WARNING',
          `第 ${this.startFailCounter} 次起動失敗 (${reason}) — 準備自動重試`,
          true
        );
        this.state = 'RETRY_WAIT';
        this.tRetryDelay = 0;
        this.stepNum = 1;
      }
    }

    _calcAdDa() {
      const makeAi = (ch, name, pv, lrv, urv, unit, wireBreak = false) => {
        let ma = 4.0 + 16.0 * clamp((pv - lrv) / (urv - lrv), 0, 1);
        let raw = Math.round((ma / 20.0) * 4095);
        let quality = 'GOOD';
        if (wireBreak) {
          ma = 0.0;
          raw = 0;
          quality = 'WIRE_BREAK (<3.6mA)';
        }
        return { ch, name, type: 'AI (ADC)', range: `${lrv}–${urv} ${unit}`, signal: `${ma.toFixed(2)} mA`, raw, pv: wireBreak ? 'FAULT' : `${pv.toFixed(1)} ${unit}`, quality };
      };

      const makeAo = (ch, name, pv, lrv, urv, unit, isVolt = false) => {
        const norm = clamp((pv - lrv) / (urv - lrv), 0, 1);
        if (isVolt) {
          const v = norm * 10.0;
          const raw = Math.round(norm * 4095);
          return { ch, name, type: 'AO (DAC)', range: `${lrv}–${urv} ${unit}`, signal: `${v.toFixed(2)} V`, raw, pv: `${pv.toFixed(1)} ${unit}`, quality: 'GOOD' };
        }
        const ma = 4.0 + 16.0 * norm;
        const raw = Math.round((ma / 20.0) * 4095);
        return { ch, name, type: 'AO (DAC)', range: `${lrv}–${urv} ${unit}`, signal: `${ma.toFixed(2)} mA`, raw, pv: `${pv.toFixed(1)} ${unit}`, quality: 'GOOD' };
      };

      const signedTarget = this.activeDir === 'ASTERN' ? -this.targetRpm : this.targetRpm;
      return [
        makeAi('AI-01', 'PT-01 主起動空氣壓力', this.airReceiverBar, 0, 35, 'bar', this.faults.sensorWireBreak),
        makeAi('AI-02', 'PT-02 控制空氣壓力', this.controlAirBar, 0, 10, 'bar'),
        makeAi('AI-03', 'PT-03 主機滑油壓力', this.lubeOilBar, 0, 6, 'bar'),
        makeAi('AI-04', 'PT-04 HPS 伺服油壓力', this.hpsServoBar, 0, 350, 'bar'),
        makeAi('AI-05', 'ST-01 曲軸轉速編碼器', this.rpm, 0, 120, 'RPM'),
        makeAo('AO-01', 'FC-01 FIVA 燃油指數命令', this.fuelIndex, 0, 100, '%'),
        makeAo('AO-02', 'SC-01 調速器目標轉速類比', signedTarget, -100, 100, 'RPM', true)
      ];
    }

    _buildSnapshot() {
      const perms = this.evaluatePermissives(
        this.state === 'AIR_CRANKING' || this.state === 'IGNITION' || this.state === 'SLOW_TURNING'
      );
      return {
        simTime: this.simTime,
        commStatus: 'ONLINE',
        station: this.station,
        opMode: this.opMode,
        requestedDir: this.requestedDir,
        activeDir: this.activeDir,
        telegraphNotch: this.telegraphNotch,
        targetRpm: this.targetRpm,
        manualDirSelect: this.manualDirSelect,
        airReceiverBar: this.airReceiverBar,
        controlAirBar: this.controlAirBar,
        lubeOilBar: this.lubeOilBar,
        hpsServoBar: this.hpsServoBar,
        scavengeAirBar: this.scavengeAirBar,
        autoCompressor: this.autoCompressor,
        compressorRunning: this.compressorRunning,
        turningGearEngaged: this.turningGearEngaged,
        lubeOilPumpOn: this.lubeOilPumpOn,
        hpsPumpOn: this.hpsPumpOn,
        auxBlowerRunning: this.auxBlowerRunning,
        coldEngineSlowTurnReq: this.coldEngineSlowTurnReq,
        eStopActive: this.eStopActive,
        rpm: this.rpm,
        crankAngle: this.crankAngle,
        fuelIndex: this.fuelIndex,
        engineRunning: this.engineRunning,
        doMsvOpen: this.doMsvOpen,
        doSlowTurn: this.doSlowTurn,
        doFuelEnable: this.doFuelEnable,
        msvPosition: this.msvPosition,
        diMsvOpenFb: this.diMsvOpenFb,
        diMsvCloseFb: this.diMsvCloseFb,
        diAheadCmd: this.diAheadCmd,
        diAsternCmd: this.diAsternCmd,
        state: this.state,
        stepNum: this.stepNum,
        subMsg: this.subMsg,
        tValveFb: this.tValveFb,
        tSlowTurn: this.tSlowTurn,
        tStartWindow: this.tStartWindow,
        tRetryDelay: this.tRetryDelay,
        startFailCounter: this.startFailCounter,
        totalStarts: this.totalStarts,
        startLockout: this.startLockout,
        latchedFaults: Array.from(this.latchedFaults),
        permissives: perms,
        adda: this._calcAdDa(),
        alarms: Object.values(this.alarms)
          .filter((a) => a.active)
          .sort((a, b) => {
            const sevDiff = (b.severity === 'CRITICAL' ? 1 : 0) - (a.severity === 'CRITICAL' ? 1 : 0);
            if (sevDiff !== 0) return sevDiff;
            const ackDiff = (a.ack ? 1 : 0) - (b.ack ? 1 : 0);
            if (ackDiff !== 0) return ackDiff;
            return (b.seq || 0) - (a.seq || 0);
          }),
        eventLog: this.eventLog.slice(0, 120),
        trendData: this.trendData.slice()
      };
    }

    getDisplaySnapshot() {
      if (this.commLost) {
        return Object.assign({}, this.lastValidSnapshot, {
          commStatus: 'LOST',
          eventLog: this.eventLog.slice(0, 120)
        });
      }
      return this.lastValidSnapshot;
    }

    exportEventsCSV() {
      const header = 'Timestamp,SimTime,Category,Description\n';
      const rows = this.eventLog
        .slice()
        .reverse()
        .map((e) => `"${e.time}","${e.simTime}","${e.category}","${e.text.replace(/"/g, '""')}"`)
        .join('\n');
      return '\uFEFF' + header + rows;
    }
  }

  global.MEC_CONSTANTS = CONSTANTS;
  global.MECStartModel = MECStartModel;
})(window);
