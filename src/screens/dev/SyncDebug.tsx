// 개발용: 브라우저마다 화면-소리 시각 계산에 쓰는 값이 어떻게 나오는지 본다(배포 빌드에서는 빠진다).
// 사파리에서 그림이 소리와 어긋난다는 보고(2026-12)를 확인하려고 만들었다. 화면 문구가 아니라 tx()를 쓰지 않는다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { engine } from '../../audio/useEngine';
import { profileStore } from '../../store/profile';

const ms = (s: number | null | undefined) => (typeof s === 'number' && Number.isFinite(s) ? `${(s * 1000).toFixed(1)} ms` : '없음');

/** 소리 감지기(오디오 스레드). 입력이 문턱값(thr)을 넘으며 갑자기 커지는 순간의 오디오 시각을 보낸다 */
async function ensureProbe(c: AudioContext) {
  const w = window as unknown as { __hitProbe?: boolean };
  if (w.__hitProbe) return;
  const code = `class HitProbe extends AudioWorkletProcessor { constructor(o){ super(); this.env = 0; this.last = -1; this.thr = (o && o.processorOptions && o.processorOptions.thr) || 0.004; }
 process(inputs){ const d = inputs[0][0]; if (!d) return true; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); const prev = this.env; this.env = Math.max(a, this.env * 0.998); const t = currentTime + i / sampleRate; if (a > this.thr && a > prev * 2.5 && t - this.last > 0.2) { this.port.postMessage(t); this.last = t; } } return true; } }
registerProcessor('hit-probe', HitProbe);`;
  await c.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'application/javascript' })));
  w.__hitProbe = true;
}

export default function SyncDebug() {
  const [running, setRunning] = useState(false);
  const [rows, setRows] = useState<[string, string][]>([]);
  const boxA = useRef<HTMLDivElement>(null);
  const boxB = useRef<HTMLDivElement>(null);
  const frames = useRef<number[]>([]);
  const beatEl = useRef<HTMLDivElement>(null);
  // 오디오 시계가 실제 시간과 같은 빠르기로 가는지 보려고 시작 순간의 두 시계를 적어 둔다
  const clock0 = useRef<{ perf: number; ctx: number } | null>(null);

  const start = async (from: number) => {
    await engine.unlock();
    if (engine.state.songId !== 'hbd') await engine.loadSong('hbd');
    engine.play(from);
    clock0.current = engine.ctx ? { perf: performance.now(), ctx: engine.ctx.currentTime } : null;
    setRunning(true);
  };
  // 자동 측정: 실제로 출력되는 카혼 신호를 오디오 스레드에서 샘플 단위로 감시해,
  // "소리가 실제로 난 곡 위치"와 "타임라인(그림이 쓰는 음 위치)"의 차이를 잰다. 귀로 듣지 않아도 된다.
  const [auto, setAuto] = useState<string[] | null>(null);
  const runAuto = async () => {
    setAuto(['재는 중… (약 12초)']);
    await engine.unlock();
    if (engine.state.songId !== 'hbd') await engine.loadSong('hbd');
    const c = engine.ctx;
    const an = engine.analyser('cajon');
    if (!c || !an || !c.audioWorklet) { setAuto(['이 브라우저는 AudioWorklet을 지원하지 않아 잴 수 없어요.']); return; }
    await ensureProbe(c);
    const node = new AudioWorkletNode(c, 'hit-probe', { processorOptions: { thr: 0.004 } });
    const sink = c.createGain();
    sink.gain.value = 0;
    node.connect(sink);
    sink.connect(c.destination);
    an.connect(node);
    const hits: number[] = [];
    node.port.onmessage = (e) => hits.push(e.data as number);
    engine.play(0);
    clock0.current = { perf: performance.now(), ctx: c.currentTime };
    setRunning(true);
    await new Promise((r) => setTimeout(r, 300));
    const ref = { ctx: c.currentTime, pos: engine.position(), song: engine.songTime(), perf: performance.now() };
    await new Promise((r) => setTimeout(r, 12000));
    const end = { ctx: c.currentTime, perf: performance.now() };
    engine.pause();
    setRunning(false);
    an.disconnect(node);
    node.disconnect();
    const ons = (engine.timeline('cajon')?.onsets ?? []).map((o) => o.t);
    const pos = hits.map((t) => ref.pos + (t - ref.ctx)).filter((p) => p > 0.3 && p < 11.5);
    const errs = pos.map((p) => {
      let b = 1e9;
      for (const o of ons) if (Math.abs(p - o) < Math.abs(b)) b = p - o;
      return b * 1000;
    });
    const rate = (end.ctx - ref.ctx) / ((end.perf - ref.perf) / 1000);
    setAuto([
      `감지한 실제 카혼 타격: ${pos.length}번 (그 구간 타임라인 음 ${ons.filter((o) => o > 0.3 && o < 11.5).length}개)`,
      `실제 타격 − 타임라인(ms): ${errs.map((e) => e.toFixed(1)).join(', ') || '없음'}`,
      `실제 타격 곡 위치(초): ${pos.map((p) => p.toFixed(3)).join(', ')}`,
      `그림이 오디오보다 늦게 그려지는 양: ${((ref.pos - ref.song) * 1000).toFixed(1)} ms`,
      `오디오 시계 빠르기(오디오 ÷ 실제): ${rate.toFixed(5)}`,
    ]);
  };

  // 듣고 누르기 측정: 1.5초마다 딸깍(14번). 들리는 순간에 맞춰 누르면
  // (누른 오디오 시각 − 딸깍을 만든 오디오 시각) = 실제로 들리기까지의 지연(+ 사람 오차 수십 ms).
  // 간격이 길어서 0.6초(한 박) 넘게 늦어도 다른 딸깍과 헷갈리지 않는다.
  const [tap, setTap] = useState<{ on: boolean; lines: string[] } | null>(null);
  const tapState = useRef<{ clicks: number[]; taps: number[] } | null>(null);
  const runTap = async () => {
    await engine.unlock();
    const c = engine.ctx;
    if (!c) return;
    engine.pause();
    const n = Math.round(c.sampleRate * 0.012);
    const click = c.createBuffer(1, n, c.sampleRate);
    const d = click.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = 0.8 * Math.sin((2 * Math.PI * 1500 * i) / c.sampleRate) * Math.sin((Math.PI * i) / n);
    const t0 = c.currentTime + 1.5;
    const clicks: number[] = [];
    for (let k = 0; k < 14; k++) {
      const b = new AudioBufferSourceNode(c, { buffer: click });
      b.connect(c.destination);
      b.start(t0 + k * 1.5);
      clicks.push(t0 + k * 1.5);
    }
    tapState.current = { clicks, taps: [] };
    setTap({ on: true, lines: ['딸깍이 들릴 때마다 아래 [탁]이나 스페이스바를 눌러 주세요. 처음 몇 번은 연습이에요.'] });
    await new Promise((r) => setTimeout(r, 1500 + 14 * 1500 + 800));
    const st = tapState.current;
    tapState.current = null;
    // 연습 3번을 빼고, 누른 순간마다 가장 가까운 딸깍(±0.75초)과의 차이
    const diffs = st.taps
      .map((t) => {
        let best = 1e9;
        for (const k of st.clicks.slice(3)) if (Math.abs(t - k) < Math.abs(best)) best = t - k;
        return Math.abs(best) <= 0.75 ? best * 1000 : null;
      })
      .filter((x): x is number => x !== null)
      .sort((a, b) => a - b);
    const med = diffs.length ? diffs[diffs.length >> 1] : null;
    const reported = ((c.baseLatency || 0) + (typeof c.outputLatency === 'number' ? c.outputLatency : 0)) * 1000;
    setTap({
      on: false,
      lines: [
        `쓴 누름: ${diffs.length}번`,
        `누른 순간 − 소리를 만든 순간(ms): ${diffs.map((x) => x.toFixed(0)).join(', ') || '없음'}`,
        `가운데 값: ${med === null ? '없음' : med.toFixed(0) + ' ms'}  (사람 오차 ±50 ms 정도 포함)`,
        `브라우저가 알려 준 출력 지연: ${reported.toFixed(1)} ms`,
        med === null ? '누른 기록이 부족해요. 다시 해 주세요.' : med - reported > 150 ? `→ 실제로 들리기까지 브라우저가 알려 준 것보다 약 ${(med - reported).toFixed(0)} ms 더 걸려요. 이만큼 그림이 소리보다 앞서요.` : '→ 실제 지연이 브라우저가 알려 준 값과 비슷해요(차이 150 ms 이하).',
      ],
    });
  };
  const doTap = useCallback(() => {
    const st = tapState.current;
    const c = engine.ctx;
    if (st && c) st.taps.push(c.currentTime);
  }, []);
  useEffect(() => {
    if (!tap?.on) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') { e.preventDefault(); doTap(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tap?.on, doTap]);

  const stop = () => {
    engine.pause();
    setRunning(false);
  };

  // 카혼 소리가 나는 순간 네모를 칠한다: A는 지금 쓰는 보정 시각, B는 보정 없이 오디오가 만들어지는 시각
  useEffect(() => {
    if (!running) return;
    let id = 0;
    const lit = (t: number) => (engine.timeline('cajon')?.onsets ?? []).some((o) => t - o.t >= 0 && t - o.t < 0.1);
    const loop = () => {
      const now = performance.now();
      frames.current = [...frames.current.filter((f) => now - f < 1000), now];
      if (boxA.current) boxA.current.style.background = lit(engine.songTime()) ? '#1f1b16' : '#f3ede1';
      if (boxB.current) boxB.current.style.background = lit(engine.position()) ? '#1f1b16' : '#f3ede1';
      // 그림 기준 박 번호(1–3): 들리는 박과 같이 세어 보기
      if (beatEl.current) {
        const b = Math.floor((engine.songTime() - 0.6) / 0.6);
        beatEl.current.textContent = b >= 0 ? String((b % 3) + 1) : '·';
      }
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [running]);

  useEffect(() => {
    const t = window.setInterval(() => {
      const c = engine.ctx;
      if (!c) return;
      const hasTs = typeof (c as { getOutputTimestamp?: unknown }).getOutputTimestamp === 'function';
      const ts = hasTs ? c.getOutputTimestamp() : null;
      const pnow = performance.now();
      setRows([
        ['브라우저', navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 120)],
        ['표본 빈도', `${c.sampleRate} Hz`],
        ['baseLatency', ms(c.baseLatency)],
        ['outputLatency', typeof c.outputLatency === 'number' ? ms(c.outputLatency) : '지원 안 함'],
        ['getOutputTimestamp', hasTs ? '지원' : '지원 안 함'],
        ['ts.contextTime', ts?.contextTime != null ? ts.contextTime.toFixed(3) : '없음'],
        ['currentTime', c.currentTime.toFixed(3)],
        ['currentTime − ts.contextTime', ts?.contextTime ? ms(c.currentTime - ts.contextTime) : '없음'],
        ['performance.now() − ts.performanceTime', ts?.performanceTime ? ms((pnow - ts.performanceTime) / 1000) : '없음'],
        ['저장된 직접 보정(userOffsetMs, + = 그림을 늦춤)', `${profileStore.get().sync.userOffsetMs} ms · ${profileStore.get().sync.method}`],
        ['보정량(만드는 시각 − 그림 시각)', running ? ms(engine.position() - engine.songTime()) : '재생 중에만'],
        ['화면 갱신', `${frames.current.length}번/초`],
        ['곡 위치(그림 기준)', `${engine.songTime().toFixed(2)} 초`],
        ...((): [string, string][] => {
          const k = clock0.current;
          if (!running || !k) return [['오디오 시계 빠르기', '재생 중에만']];
          const wall = (performance.now() - k.perf) / 1000;
          const audio = c.currentTime - k.ctx;
          return [
            ['오디오 시계 빠르기(오디오 ÷ 실제)', wall > 0.5 ? (audio / wall).toFixed(5) : '재는 중'],
            ['오디오 시계 − 실제 시간(누적)', `${((audio - wall) * 1000).toFixed(0)} ms (${wall.toFixed(1)}초 동안)`],
          ];
        })(),
        ['스템 길이(초)', (['piano', 'cajon', 'trumpet', 'bass'] as const).map((id) => { const tl = engine.timeline(id); return `${id} ${tl ? (tl.rms.length * tl.hop).toFixed(2) : '-'}`; }).join(' · ')],
        ['카혼 첫 음들(초)', (engine.timeline('cajon')?.onsets ?? []).slice(0, 4).map((o) => o.t.toFixed(3)).join(', ')],
      ]);
    }, 250);
    return () => window.clearInterval(t);
  }, [running]);

  return (
    <main className="page stack-lg" style={{ maxWidth: 760 }}>
      <h1 style={{ margin: 0 }}>화면-소리 시각 측정 (개발용)</h1>
      <p style={{ margin: 0 }}>카혼만 크게 들으며 두 네모 중 어느 쪽이 소리와 같이 깜빡이는지 봐 주세요. 아래 표를 화면째 찍어 보내 주시면 돼요.</p>
      <div className="row">
        {!running ? (
          <>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => start(0)}>처음부터 재생</button>
            <button type="button" className="btn btn-lg" onClick={() => start(7.2)}>1줄부터 재생</button>
            <button type="button" className="btn btn-lg" onClick={() => void runAuto()}>자동 측정 (12초)</button>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => void runTap()}>듣고 누르기로 지연 재기 (25초)</button>
          </>
        ) : (
          <button type="button" className="btn btn-lg" onClick={stop}>멈추기</button>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <figure style={{ margin: 0 }}>
          <div ref={boxA} style={{ height: 140, border: '2px solid #1f1b16', background: '#f3ede1' }} />
          <figcaption style={{ marginTop: 6, fontWeight: 700 }}>A · 지금 합주실 방식(보정함)</figcaption>
        </figure>
        <figure style={{ margin: 0 }}>
          <div ref={boxB} style={{ height: 140, border: '2px solid #1f1b16', background: '#f3ede1' }} />
          <figcaption style={{ marginTop: 6, fontWeight: 700 }}>B · 보정 안 함</figcaption>
        </figure>
      </div>
      <div ref={beatEl} aria-hidden="true" style={{ fontSize: 96, fontWeight: 800, lineHeight: 1, textAlign: 'center' }}>·</div>
      <p style={{ margin: 0, textAlign: 'center' }}>위 숫자는 그림 기준 박(쿵-짝-짝 = 1-2-3)이에요. 들리는 박과 같이 세어 보세요.</p>
      {tap && (
        <section aria-live="polite" style={{ border: '2px solid #1f1b16', padding: 16 }} className="stack">
          <h2 style={{ margin: 0, fontSize: 20 }}>듣고 누르기 측정</h2>
          {tap.on && (
            <button type="button" className="btn btn-primary" style={{ minHeight: 120, fontSize: 32 }} onPointerDown={(e) => { e.preventDefault(); doTap(); }}>탁</button>
          )}
          {tap.lines.map((l) => <p key={l} style={{ margin: '4px 0', fontVariantNumeric: 'tabular-nums' }}>{l}</p>)}
        </section>
      )}
      {auto && (
        <section aria-live="polite" style={{ border: '2px solid #1f1b16', padding: 16 }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 20 }}>자동 측정 결과</h2>
          {auto.map((l) => <p key={l} style={{ margin: '4px 0', fontVariantNumeric: 'tabular-nums' }}>{l}</p>)}
        </section>
      )}
      <table style={{ borderCollapse: 'collapse', fontSize: 15 }}>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k} style={{ borderTop: '1px solid var(--hairline)' }}>
              <th style={{ textAlign: 'left', padding: '6px 12px 6px 0', fontWeight: 600, verticalAlign: 'top' }}>{k}</th>
              <td style={{ padding: '6px 0', fontVariantNumeric: 'tabular-nums', wordBreak: 'break-all' }}>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
