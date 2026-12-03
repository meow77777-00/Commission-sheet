// 샘플 외관표 (기능 확인용)
import { newProject, createModule } from './schema.js';
import { addBlob } from './assets.js';
import { uid } from '../util.js';

async function load(project, name) {
  const res = await fetch(new URL(`../../samples/${name}.png`, import.meta.url));
  const blob = await res.blob();
  const meta = await addBlob(blob, name + '.png');
  project.assets[meta.id] = meta;
  return meta.id;
}

const tag = (text, color = null) => ({ id: uid('t'), text, color });

export async function buildSampleProject() {
  const p = newProject('샘플 · 새벽과 여름');
  const img = async (n) => ({ assetId: await load(p, n), crop: null, frame: 'none', radius: null, border: null });

  const side = async (key, s) => {
    const mods = [];
    const hs = createModule('headshots'); hs.data.images = [await img(s.h1), await img(s.h2)]; mods.push(hs);
    const fb = createModule('fullbody'); fb.data.image = await img(s.fb); mods.push(fb);
    const tk = createModule('token'); tk.data.image = await img(s.tk); mods.push(tk);
    const pr = createModule('profile');
    pr.data.fields = [
      { id: uid('f'), label: '원어 이름', value: s.orig },
      { id: uid('f'), label: '이름', value: s.name },
      { id: uid('f'), label: '영어 이름', value: s.en },
      { id: uid('f'), label: '성별', value: s.sex },
      { id: uid('f'), label: '나이', value: s.age },
      { id: uid('f'), label: '키', value: s.height },
      { id: uid('f'), label: '직업', value: s.job },
    ];
    mods.push(pr);
    const ps = createModule('personality');
    ps.data.html = `<p>${s.pers}</p>`;
    ps.data.tags = s.tags.map((t) => tag(t));
    mods.push(ps);
    const ap = createModule('appearance');
    ap.data.html = s.app;
    mods.push(ap);
    const co = createModule('callout');
    co.data.title = '꼭 지켜 주세요';
    co.data.html = s.must;
    mods.push(co);
    const pl = createModule('palette');
    pl.data.colors = s.colors.map(([hex, name, usage]) => ({ id: uid('c'), hex, name, usage }));
    mods.push(pl);
    const sy = createModule('symbols');
    sy.data.items = s.syms.map(([value, name, desc]) => ({ id: uid('s'), kind: 'emoji', value, name, desc, size: null }));
    sy.data.size = 110;
    mods.push(sy);
    p.regions[key].modules = mods;
    p.regions[key].name = s.name;
  };

  await side('A', {
    name: '윤새벽', orig: 'ユン・セビョク', en: 'Yoon Saebyeok', sex: '남성', age: '27세', height: '183cm', job: '천문대 연구원',
    h1: 'head_a1', h2: 'head_a2', fb: 'fullbody_a', tk: 'token_a',
    pers: '말수가 적고 차분하지만 좋아하는 것 앞에서는 <b>눈빛이 확 달라진다</b>. 밤샘이 잦아 늘 조금 졸린 얼굴.',
    tags: ['무심다정', '야행성', '관찰자'],
    app: '<ul><li>흑발, 앞머리가 눈썹을 살짝 덮는 길이</li><li>눈 밑 <span style="color:#c0392b">왼쪽에만 점 하나</span></li><li>항상 남색 니트, 소매를 손등까지 내려 입음</li></ul>',
    must: '<p>안경은 <b>작업할 때만</b> 착용합니다. 일러스트에서는 벗은 모습으로 그려 주세요.</p>',
    colors: [['#3b3446', '머리카락', ''], ['#f6e3d8', '피부', ''], ['#5d4656', '눈', ''], ['#7f9cc4', '니트', '메인 의상'], ['#3d3a46', '하의', '']],
    syms: [['🌙', '초승달', '밤에 깨어 있는 사람'], ['🔭', '망원경', '']],
  });
  await side('B', {
    name: '한여름', orig: 'ハン・ヨルム', en: 'Han Yeoreum', sex: '여성', age: '25세', height: '164cm', job: '플로리스트',
    h1: 'head_b1', h2: 'head_b2', fb: 'fullbody_b', tk: 'token_b',
    pers: '밝고 솔직하며 표정이 풍부하다. 계획보다 직감을 믿는 편.',
    tags: ['햇살', '직진', '웃음 많음', '손재주'],
    app: '<p>밝은 갈색 단발, 끝이 바깥으로 뻗친다. 오른쪽 귀에만 <mark>작은 링 피어싱 두 개</mark>.</p><p>앞치마 주머니에 늘 원예 가위를 꽂고 다닌다.</p>',
    must: '<p>피어싱은 <b>오른쪽 귀</b>입니다. 좌우가 바뀌지 않게 주의해 주세요.</p>',
    colors: [['#8a5a44', '머리카락', ''], ['#f6e3d8', '피부', ''], ['#c27a7a', '볼·입술', ''], ['#d08c9c', '원피스', '메인 의상'], ['#b8a16a', '피어싱', '금색']],
    syms: [['🌻', '해바라기', '가게 간판 꽃'], ['✂️', '원예 가위', '']],
  });

  const pi = createModule('pairInfo');
  pi.data.title = '새벽과 여름 사이';
  pi.data.subtitle = '밤을 지키는 사람과 낮을 피우는 사람';
  pi.data.keywords = ['소꿉친구', '쌍방 짝사랑', '느린 연애'].map((t) => tag(t));
  const il = createModule('pairIllust'); il.data.image = await img('pair');
  const rel = createModule('relation');
  rel.data.html = '<p>같은 동네에서 자란 소꿉친구. 서로의 생활 리듬이 정반대라 하루에 겹치는 시간은 해 질 녘 30분뿐이다.</p>';
  rel.data.callAtoB = '여름아';
  rel.data.callBtoA = '새벽 / 윤새벽(화났을 때)';
  rel.data.story = '<p>여름이 꽃집 문을 닫을 때쯤 새벽은 천문대로 출근한다. 그 사이의 짧은 저녁이 두 사람의 유일한 일과.</p>';
  const ps = createModule('pairSymbols');
  ps.data.items = [['🌇', '해 질 녘', '하루에 겹치는 30분'], ['☕', '보온병', '새벽이 챙겨 주는 것']].map(([value, name, desc]) => ({ id: uid('s'), kind: 'emoji', value, name, desc, size: null }));
  ps.data.size = 100;
  p.regions.pair.modules = [pi, il, rel, ps];
  return p;
}
