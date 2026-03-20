(() => {
  const FFT_SIZE = 2048;
  const SMOOTHING = 0.75;

  const btnMicStart = document.getElementById('btn-mic-start');
  const btnMicStop = document.getElementById('btn-mic-stop');
  const btnLoopStart = document.getElementById('btn-loop-start');
  const btnLoopStop = document.getElementById('btn-loop-stop');
  const btnVoskStart = document.getElementById('btn-vosk-start');
  const btnVoskStop = document.getElementById('btn-vosk-stop');
  const micStatus = document.getElementById('mic-status');
  const loopStatus = document.getElementById('loop-status');
  const appError = document.getElementById('app-error');
  const voskLog = document.getElementById('vosk-log');
  const voskPartialEl = document.getElementById('vosk-partial');
  const canvasMic = document.getElementById('canvas-mic');
  const canvasLoop = document.getElementById('canvas-loop');
  const ctxMic = canvasMic.getContext('2d');
  const ctxLoop = canvasLoop.getContext('2d');

  let audioContext = null;
  let micStream = null;
  let loopStream = null;
  let micSource = null;
  let loopSource = null;
  let micAnalyser = null;
  let loopAnalyser = null;
  let micData = null;
  let loopData = null;
  let rafId = 0;

  let voskScript = null;
  let voskGain = null;
  let voskRunning = false;

  function setStatus(el, text) {
    el.textContent = text;
  }

  function showAppError(msg) {
    if (!msg) {
      appError.hidden = true;
      appError.textContent = '';
      return;
    }
    appError.hidden = false;
    appError.textContent = msg;
  }

  function floatTo16kInt16(float32, sampleRate) {
    const ratio = sampleRate / 16000;
    const outLen = Math.floor(float32.length / ratio);
    if (outLen <= 0) return new Int16Array(0);
    const out = new Int16Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const idx = i * ratio;
      const j = Math.floor(idx);
      const f = float32[j] ?? 0;
      const s = Math.max(-1, Math.min(1, f));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  function appendVoskFinal(text) {
    if (!text) return;
    const span = document.createElement('span');
    span.textContent = `${text.trim()} `;
    voskLog.appendChild(span);
    voskLog.scrollTop = voskLog.scrollHeight;
    voskPartialEl.textContent = '';
  }

  function teardownVoskAudioNodes() {
    if (voskGain) {
      try {
        voskGain.disconnect();
      } catch {
        /* ignore */
      }
      voskGain = null;
    }
    if (voskScript) {
      try {
        voskScript.disconnect();
      } catch {
        /* ignore */
      }
      voskScript.onaudioprocess = null;
      voskScript = null;
    }
  }

  async function stopVoskUi() {
    teardownVoskAudioNodes();
    voskRunning = false;
    if (window.voskSTT) {
      window.voskSTT.removeListeners();
      await window.voskSTT.stop();
    }
    btnVoskStart.disabled = false;
    btnVoskStop.disabled = true;
    voskPartialEl.textContent = '';
  }

  function ensureAudioContext() {
    if (!audioContext) {
      audioContext = new AudioContext();
    }
    if (audioContext.state === 'suspended') {
      return audioContext.resume();
    }
    return Promise.resolve();
  }

  function disconnectNode(node) {
    if (node) {
      try {
        node.disconnect();
      } catch {
        /* ignore */
      }
    }
  }

  async function stopMic() {
    if (voskRunning) await stopVoskUi();
    if (micStream) {
      micStream.getTracks().forEach((t) => t.stop());
      micStream = null;
    }
    disconnectNode(micSource);
    micSource = null;
    micAnalyser = null;
    micData = null;
    btnMicStart.disabled = false;
    btnMicStop.disabled = true;
    setStatus(micStatus, 'Idle');
    clearCanvas(ctxMic, canvasMic);
  }

  function stopLoop() {
    if (loopStream) {
      loopStream.getTracks().forEach((t) => t.stop());
      loopStream = null;
    }
    disconnectNode(loopSource);
    loopSource = null;
    loopAnalyser = null;
    loopData = null;
    btnLoopStart.disabled = false;
    btnLoopStop.disabled = true;
    setStatus(loopStatus, 'Idle');
    clearCanvas(ctxLoop, canvasLoop);
  }

  function maybeStopDrawLoop() {
    if (!micAnalyser && !loopAnalyser) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }
  }

  function attachAnalyser(stream) {
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    analyser.smoothingTimeConstant = SMOOTHING;
    const source = audioContext.createMediaStreamSource(stream);
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    return { source, analyser, data };
  }

  function drawBars(ctx, canvas, analyser, data) {
    if (!analyser || !data) return;
    analyser.getByteFrequencyData(data);
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#0a0c10';
    ctx.fillRect(0, 0, w, h);
    const bars = 48;
    const step = Math.floor(data.length / bars);
    const barW = w / bars;
    for (let i = 0; i < bars; i++) {
      let sum = 0;
      for (let j = 0; j < step; j++) sum += data[i * step + j];
      const avg = sum / step / 255;
      const bh = Math.max(2, avg * h * 1.2);
      const hue = 210 + avg * 40;
      ctx.fillStyle = `hsl(${hue}, 65%, ${45 + avg * 35}%)`;
      ctx.fillRect(i * barW + 1, h - bh, barW - 2, bh);
    }
  }

  function clearCanvas(ctx, canvas) {
    ctx.fillStyle = '#0a0c10';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function tick() {
    if (micAnalyser) drawBars(ctxMic, canvasMic, micAnalyser, micData);
    if (loopAnalyser) drawBars(ctxLoop, canvasLoop, loopAnalyser, loopData);
    rafId = requestAnimationFrame(tick);
  }

  function ensureDrawLoop() {
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  btnMicStart.addEventListener('click', async () => {
    showAppError('');
    try {
      await ensureAudioContext();
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const { source, analyser, data } = attachAnalyser(micStream);
      micSource = source;
      micAnalyser = analyser;
      micData = data;
      btnMicStart.disabled = true;
      btnMicStop.disabled = false;
      setStatus(micStatus, 'Running');
      ensureDrawLoop();
    } catch (e) {
      setStatus(micStatus, 'Failed');
      showAppError(e.message || String(e));
    }
  });

  btnMicStop.addEventListener('click', async () => {
    await stopMic();
    maybeStopDrawLoop();
  });

  btnLoopStart.addEventListener('click', async () => {
    showAppError('');
    try {
      await ensureAudioContext();
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      stream.getVideoTracks().forEach((t) => t.stop());
      const audioTracks = stream.getAudioTracks();
      if (!audioTracks.length) {
        stream.getTracks().forEach((t) => t.stop());
        setStatus(loopStatus, 'No audio track');
        showAppError('No system audio track — try again or check OS permissions.');
        return;
      }
      loopStream = stream;
      const { source, analyser, data } = attachAnalyser(stream);
      loopSource = source;
      loopAnalyser = analyser;
      loopData = data;
      btnLoopStart.disabled = true;
      btnLoopStop.disabled = false;
      setStatus(loopStatus, 'Running');
      ensureDrawLoop();
    } catch (e) {
      setStatus(loopStatus, 'Cancelled or failed');
      if (e.name !== 'NotAllowedError' && e.name !== 'AbortError') {
        showAppError(e.message || String(e));
      }
    }
  });

  btnLoopStop.addEventListener('click', () => {
    stopLoop();
    maybeStopDrawLoop();
  });

  btnVoskStart.addEventListener('click', async () => {
    showAppError('');
    if (!window.voskSTT) {
      showAppError('Vosk bridge missing — check preload.js and restart the app.');
      return;
    }
    if (voskRunning) return;

    await ensureAudioContext();

    if (!micStream || !micSource) {
      try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const { source, analyser, data } = attachAnalyser(micStream);
        micSource = source;
        micAnalyser = analyser;
        micData = data;
        btnMicStart.disabled = true;
        btnMicStop.disabled = false;
        setStatus(micStatus, 'Running');
        ensureDrawLoop();
      } catch (e) {
        showAppError(e.message || String(e));
        return;
      }
    }

    const res = await window.voskSTT.start();
    if (!res || !res.ok) {
      showAppError((res && res.error) || 'Vosk failed to start');
      return;
    }

    window.voskSTT.removeListeners();
    window.voskSTT.onPartial((t) => {
      voskPartialEl.textContent = t;
    });
    window.voskSTT.onFinal((t) => appendVoskFinal(t));
    window.voskSTT.onError((m) => showAppError(m));

    const proc = audioContext.createScriptProcessor(4096, 1, 1);
    const gain = audioContext.createGain();
    gain.gain.value = 0;
    proc.onaudioprocess = (ev) => {
      if (!voskRunning) return;
      const ch = ev.inputBuffer.getChannelData(0);
      const sr = ev.inputBuffer.sampleRate;
      const pcm = floatTo16kInt16(ch, sr);
      if (pcm.length) window.voskSTT.sendPcmInt16(pcm);
    };
    micSource.connect(proc);
    proc.connect(gain);
    gain.connect(audioContext.destination);

    voskScript = proc;
    voskGain = gain;
    voskRunning = true;
    btnVoskStart.disabled = true;
    btnVoskStop.disabled = false;
  });

  btnVoskStop.addEventListener('click', async () => {
    await stopVoskUi();
  });

  clearCanvas(ctxMic, canvasMic);
  clearCanvas(ctxLoop, canvasLoop);
})();
