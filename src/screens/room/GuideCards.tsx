import { useMemo, useState } from 'react';
import { engine, useEngineState } from '../../audio/useEngine';
import { logEvent } from '../../store/log';
import { SONGS, labelOf } from '../../config/songs';
import { INSTRUMENT_KIND, type CardAnswer, type InstrumentId, type SongId } from '../../types';
import { ko, tx } from '../../i18n';

interface Card {
  id: string;
  text: string;
  tone: 'lavender' | 'peach' | 'ochre' | 'mint';
  action?: 'solo' | 'alternate' | 'loop';
  /** action이 'loop'일 때 되풀이할 구간 id(songs.ts의 lines)와 버튼 글자 */
  loopId?: string;
  loopLabel?: string;
  /** action이 'solo'일 때 혼자 켤 악기 */
  soloId?: InstrumentId;
  /** 응답 버튼(없으면 들렸어요·조금·잘 모르겠어요·닫기) */
  answers?: 'feeling';
}

const FEELING_CARD = (id: string): Card => ({
  id,
  get text() { return tx('모두 함께 들으면서, 이 곡이 어떤 느낌으로 다가오는지 골라 보세요. 사람마다 다르게 느껴도 괜찮아요.', 'Listen all together and choose how this song feels to you. It is fine if it feels different for each person.'); },
  tone: 'peach',
  answers: 'feeling',
});

/** 베이스를 켰다 껐다 해 보는 카드. 곡마다 다른 악기 이름(콘트라베이스·일렉 베이스)을 넣는다 */
const bassCard = (song: SongId, id: string): Card => ({
  id,
  get text() {
    const name = labelOf(song, 'bass');
    return tx(ko`${name}를 켰다 껐다 하며 번갈아 들어 보세요. 무엇이 달라지나요?`, `Turn the ${name.toLowerCase()} on and off and listen to both. What changes?`);
  },
  tone: 'ochre',
  action: 'alternate',
});

const HBD_CARDS: Card[] = [
  { id: 'hbd-1', get text() { return tx('트럼펫만 켜 보세요. 멜로디를 따라갈 수 있나요?', 'Turn on only the trumpet. Can you follow the melody?'); }, tone: 'lavender', action: 'solo', soloId: 'trumpet' },
  { id: 'hbd-2', get text() { return tx('카혼만 켜 보세요. 가운데를 치는 "쿵"과 가장자리를 치는 "탁"이 구별되나요?', 'Turn on only the cajon. Can you tell the deep "boom" from the center and the sharp "tak" from the edge?'); }, tone: 'peach', action: 'solo', soloId: 'cajon' },
  bassCard('hbd', 'hbd-3'),
  { id: 'hbd-4', get text() { return tx('3줄을 반복해 보세요. 멜로디가 크게 뛰어오르는 곳이 있어요. 느껴지나요?', 'Loop line 3. The melody makes a big jump up there. Can you feel it?'); }, tone: 'mint', action: 'loop', loopId: 'line3', get loopLabel() { return tx('3줄 반복하기', 'Loop line 3'); } },
  { id: 'hbd-5', get text() { return tx('다시 모두 함께 들으면서, 아까 혼자 들었던 악기를 찾아보세요.', 'Listen all together again, and try to find the instruments you heard alone.'); }, tone: 'lavender' },
  FEELING_CARD('hbd-feel'),
];
/** 곡 1 밖의 곡: 그 곡의 악기로 채운 안내 카드(멜로디 악기 · 박자 악기 · 베이스 · 모두 함께 · 느낌) */
function songCards(song: SongId): Card[] {
  const own = SONGS[song].instruments;
  const lead = own.find((i) => INSTRUMENT_KIND[i] === 'voice');
  const perc = own.find((i) => INSTRUMENT_KIND[i] === 'percussion');
  const cards: Card[] = [];
  if (lead) {
    const name = labelOf(song, lead);
    cards.push({ id: `${song}-1`, get text() { return tx(ko`${name}만 켜 보세요. 멜로디를 따라갈 수 있나요?`, `Turn on only the ${name}. Can you follow the melody?`); }, tone: 'lavender', action: 'solo', soloId: lead });
  }
  if (perc) {
    const name = labelOf(song, perc);
    cards.push({ id: `${song}-2`, get text() { return tx(ko`${name}만 켜 보세요. 박자를 따라갈 수 있나요?`, `Turn on only the ${name}. Can you follow the beat?`); }, tone: 'peach', action: 'solo', soloId: perc });
  }
  if (own.includes('bass')) {
    cards.push(bassCard(song, `${song}-3`));
  }
  if (SONGS[song].lines.some((l) => l.id === 'chorus')) {
    cards.push({
      id: `${song}-4`,
      get text() { return tx('코러스를 반복해 보세요. 같은 가락이 다시 나와요. 알아챌 수 있나요?', 'Loop the chorus. The same tune comes back. Can you notice it?'); },
      tone: 'mint',
      action: 'loop',
      loopId: 'chorus',
      get loopLabel() { return tx('코러스 반복하기', 'Loop the chorus'); },
    });
  }
  cards.push({ id: `${song}-5`, get text() { return tx('다시 모두 함께 들으면서, 아까 혼자 들었던 악기를 찾아보세요.', 'Listen all together again, and try to find the instruments you heard alone.'); }, tone: 'lavender' });
  cards.push(FEELING_CARD(`${song}-feel`));
  return cards;
}

/** 혼자 켜기 버튼 글자. 곡 1의 트럼펫·카혼은 원래 문구를 그대로 쓴다 */
function soloLabel(song: SongId, id: InstrumentId): string {
  if (id === 'trumpet') return tx('트럼펫만 켜기', 'Trumpet only');
  if (id === 'cajon') return tx('카혼만 켜기', 'Cajon only');
  const name = labelOf(song, id);
  return tx(ko`${name}만 켜기`, `${name} only`);
}

const ANSWERS: { v: CardAnswer; label: string }[] = [
  { v: 'heard', get label() { return tx('들렸어요', 'I heard it'); } },
  { v: 'some', get label() { return tx('조금', 'Somewhat'); } },
  { v: 'unsure', get label() { return tx('잘 모르겠어요', 'Not sure'); } },
  { v: 'close', get label() { return tx('닫기', 'Close'); } },
];
const FEELINGS: { v: CardAnswer; label: string }[] = [
  { v: 'happy', get label() { return tx('신나요', 'Cheerful'); } },
  { v: 'warm', get label() { return tx('따뜻해요', 'Warm'); } },
  { v: 'calm', get label() { return tx('차분해요', 'Calm'); } },
  { v: 'sad', get label() { return tx('쓸쓸해요', 'Lonely'); } },
  { v: 'unsure', get label() { return tx('잘 모르겠어요', 'Not sure'); } },
  { v: 'close', get label() { return tx('닫기', 'Close'); } },
];

export function GuideCards({ song, onSolo }: { song: SongId; onSolo: (id: InstrumentId) => void }) {
  const cards = useMemo(() => (song === 'hbd' ? HBD_CARDS : songCards(song)), [song]);
  const [i, setI] = useState(0);
  const st = useEngineState();
  const card = cards[i];

  if (!card) {
    return (
      <section className="card card-soft" aria-label={tx('안내', 'Guide')}>
        <p style={{ margin: 0 }}>{tx('안내 카드를 모두 봤어요.', 'You have seen all the guide cards.')}</p>
        <button type="button" className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => setI(0)}>
          {tx('처음부터 다시 보기', 'Start over')}
        </button>
      </section>
    );
  }

  const answer = (a: CardAnswer) => {
    logEvent({ type: 'card', cardId: card.id, answer: a });
    if (card.action === 'alternate') engine.stopAlternate();
    setI(i + 1);
  };
  const alt = st.alternating === 'bass';

  return (
    <section className={`card card-tone ${card.tone} stack`} aria-label={tx('안내 카드', 'Guide card')}>
      <p className="small" style={{ margin: 0, fontWeight: 600 }}>{tx(ko`안내 ${i + 1} / ${cards.length} · 정답은 없어요`, `Guide ${i + 1} of ${cards.length} · There is no right answer`)}</p>
      <p className="balance" style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{card.text}</p>
      <div className="row">
        {card.action === 'solo' && card.soloId && <button type="button" className="btn btn-sm" onClick={() => onSolo(card.soloId!)}>{soloLabel(song, card.soloId)}</button>}
        {card.action === 'alternate' && (
          <button
            type="button"
            className="btn btn-sm"
            aria-pressed={alt}
            onClick={() => {
              if (alt) engine.stopAlternate();
              else {
                engine.startAlternate('bass');
                logEvent({ type: 'alternate', instrument: 'bass', song });
                if (!st.playing) engine.play();
              }
            }}
          >
            {alt ? tx('번갈아 듣기 멈춤', 'Stop switching') : tx('번갈아 듣기 시작', 'Start switching')}
          </button>
        )}
        {card.action === 'loop' && card.loopId && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              const sec = engine.sections(song).find((s) => s.id === card.loopId);
              if (!sec) return;
              engine.setSection(sec, true);
              logEvent({ type: 'loop', section: sec.id, song });
              engine.play(sec.start);
            }}
          >
            {card.loopLabel}
          </button>
        )}
      </div>
      <div className="row" role="group" aria-label={tx('응답', 'Your answer')}>
        {(card.answers === 'feeling' ? FEELINGS : ANSWERS).map((a) => (
          <button key={a.v} type="button" className="btn btn-sm" onClick={() => answer(a.v)}>
            {a.label}
          </button>
        ))}
      </div>
    </section>
  );
}
