// Shared line icons and original gold illustrations for the design study.
const paths = {
  home:'M3 3v17h18M6 14l4-5 4 3 6-8m-5 0h5v5',
  holdings:'M3 9l9-5 9 5v10l-9 4-9-4zM3 9l9 4 9-4m-9 4v10m-5-16 9 4',
  calendar:'M6 4h12q3 0 3 3v11q0 3-3 3H6q-3 0-3-3V7q0-3 3-3M3 10h18M8 2v5m8-5v5M7 14h1m4 0h1m4 0h.1M7 17h1m4 0h1',
  user:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-1a8 6 0 0 1 16 0v1',
  plus:'M12 4v16M4 12h16',close:'M5 5l14 14M19 5 5 19',down:'M6 9l6 6 6-6',right:'M9 5l7 7-7 7',left:'M15 5l-7 7 7 7',
  check:'M4 13l5 5L20 6',arrow:'M4 12h16m-6-6 6 6-6 6',up:'M5 18 18 5M6 5h12v12',
  eye:'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hidden:'M3 3l18 18M5 6Q2 9 2 12q7 10 15 6M9 5q7-2 13 7l-3 4M9 10a3 3 0 0 0 5 5',
  read:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  feedback:'M6 4h12q3 0 3 3v8q0 3-3 3h-7l-6 4v-4q-2 0-2-3V7q0-3 3-3M7 9h10M7 13h6',
  cloud:'M8 19H6a5 5 0 1 1 0-10 6 6 0 0 1 12-1 5.5 5.5 0 0 1 0 11h-2M12 21v-9m-3 3 3-3 3 3',
  crown:'M3 6l5 5 4-8 4 8 5-5-2 11H5L3 6ZM6 21h12',
  settings:'M10 2h4l1 3 3-1 3 4-2 2v4l2 2-3 4-3-1-1 3h-4l-1-3-3 1-3-4 2-2v-4L3 8l3-4 3 1 1-3ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
  temp:'M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0M12 9v9M18 6h2m-2 4h1',
  calculator:'M7 2h10q3 0 3 3v14q0 3-3 3H7q-3 0-3-3V5q0-3 3-3M8 7h8m-8 5h.1m3.9 0h.1m3.9 0h.1M8 17h.1m3.9 0h.1m3.9 0h.1',
  bell:'M5 9a7 7 0 0 1 14 0q0 6 2 7v1H3v-1q2-1 2-7M10 21q2 2 4 0',
  share:'M12 15V2M8 6l4-4 4 4M5 10H3v11h18V10h-2',
  vault:'M3 14h8l2 6H1l2-6Zm10 0h8l2 6H11m-5-9 2-6h8l2 6H6Z',
  search:'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM16 16l5 5',
  filter:'M3 6h10m4 0h4M3 17h4m4 0h10M17 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  ring:'M12 3a9 9 0 1 0 9 9h-9zM16 3q4 1 5 5h-5z',
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2',
  globe:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M3 12h18M12 2q-8 10 0 20 8-10 0-20',
  secure:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 16v-5m0-4v.5',
  trophy:'M7 3h10v7a5 5 0 1 1-10 0zM7 5H3q0 7 4 7M17 5h4q0 7-4 7m-5 4v5M7 21h10',
  bag:'M4 7h16l1 14H3L4 7ZM8 10V6a4 4 0 1 1 8 0v4',
  export:'M12 3v12m-5-5 5 5 5-5M3 15v6h18v-6',
  mail:'M3 5h18v14H3zM3 6l9 7 9-7',
  expand:'M3 9V3h6M15 3h6v6M3 15v6h6M21 15v6h-6',
  edit:'M4 16 16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4',
  layers:'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5',
  gift:'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C2 8 5-4 12 8c7-12 10 0 0 0',
  flame:'M12 2q0 4-5 8l-1-3q-8 13 6 15 12-1 7-14l-1 3Q17 5 12 2Z',
  bank:'M3 9l9-6 9 6zM6 12v5m6-5v5m6-5v5M3 21h18',
  reset:'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  grid:'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z'
};
const icon=(name,size=20)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
const mark=`<svg width="32" height="32" viewBox="0 0 40 40" fill="currentColor"><path d="M20 2 38 13 20 24 2 13zm0 6-8 5 8 5 8-5z" fill-rule="evenodd"/><path d="m2 18 18 11 18-11v7L20 36 2 25z"/></svg>`;

const gradients={
  face:['#b4731e','#fbd97d','#fff3c0','#f7c859','#d9962a','#ffdc75'],
  front:['#9b520a','#ffe17c','#d48616','#9e540a','#dc9a2d'],
  side:['#a15f14','#ffca4f','#ffec9d','#cc7b11'],
  rim:['#fefacb','#f6ac34','#fff6b8','#af6a17','#ffce56','#fff5b5'],
  metal:['#fdf4bc','#ffc755','#a66014','#fff0a7','#c17c1d','#eab44d']
};
const metalDefs=`<svg class="defs" aria-hidden="true"><defs>
  ${Object.entries(gradients).map(([key,colors])=>`<linearGradient id="${key}" x2="${key==='face'?'.96':'1'}" y2="${key==='face'?'.35':'.07'}">${colors.map((color,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${color}"/>`).join('')}</linearGradient>`).join('')}
  <radialGradient id="bead" cx=".32" cy=".19" r=".85"><stop stop-color="#fffde9"/><stop offset=".15" stop-color="#ffed96"/><stop offset=".52" stop-color="#f3b638"/><stop offset=".84" stop-color="#aa6113"/><stop offset="1" stop-color="#f2bd4f"/></radialGradient>
  <g id="bar" stroke-linejoin="round">
    <path d="M6 47 66 9Q69 7 73 9L109 21 116 42 51 85 1 67Z" fill="url(#front)" stroke="#8c581c"/>
    <path d="M49 63 109 21 116 42 51 85Z" fill="url(#side)" stroke="url(#rim)"/>
    <path d="M6 47 66 9Q69 7 73 9L108 21Q111 22 108 24L51 63Q49 65 45 64L7 50Q4 49 6 47Z" fill="url(#face)" stroke="url(#rim)" stroke-width="2"/>
    <path d="m11 48 58-37 35 12-56 38z" fill="none" stroke="#fff5b6" stroke-opacity=".77"/>
    <g transform="matrix(.9 .31 -.72 .47 65 20)" text-anchor="middle" fill="#955816">
      <circle r="7" cx="15" cy="3" stroke="#ab7727" stroke-width="1" fill="none"/>
      <path d="m10 2 5-3 5 3-5 3zm0 2 5 3 5-3v1l-5 3-5-3"/>
      <text x="15" y="21" font-size="9" font-weight="800">GOLD</text><text x="15" y="30" font-size="7">999.9</text>
    </g>
    <path d="M7 51 46 65 51 65 109 25M2 66l48 17 64-42" fill="none" stroke="#fff2ab" opacity=".78"/>
  </g>
  <path id="spark" d="M0-12Q1-1 10 0 1 1 0 12-1 1-10 0-1-1 0-12Z" fill="#fff8d9"/>
</defs></svg>`;

function bullion() {
  return `<svg class="bullion" viewBox="0 0 202 158" aria-hidden="true">
   <g transform="rotate(-6 101 79)">
    <use href="#bar" x="16" y="43"/><use href="#bar" x="68" y="60"/><use href="#bar" x="43" y="27"/>
    <use href="#spark" x="50" y="74"/><use href="#spark" x="153" y="49"/>
    <use href="#spark" transform="translate(171 32)scale(.55)"/>
   </g></svg>`;
}
const kinds=['金条','金饰','金豆','积存金','其他'];
function asset(kind,size=44){
  let art={
    金条:'<use href="#bar" y="10"/>',
    金饰:'<path d="M15 7Q29 57 60 58T105 7" stroke="url(#metal)" stroke-width="5" fill="none"/><circle cx="60" cy="76" r="22" stroke="url(#rim)" stroke-width="10" fill="none"/><path d="m45 57 15-13 15 13-15 16z" fill="url(#face)"/>',
    金豆:'<circle cx="58" cy="59" r="42" fill="url(#bead)"/><use href="#spark" x="35" y="28"/>',
    积存金:[80,64,48].map(y=>`<path d="M16 ${y}v10a44 14 0 0 0 88 0V${y}" fill="url(#front)"/><ellipse cx="60" cy="${y}" rx="44" ry="16" fill="url(#face)" stroke="#fff5c8" stroke-width="2"/>`).join('')+'<ellipse cx="60" cy="48" rx="34" ry="11" fill="none" stroke="#b87c29" stroke-width="2"/>',
    其他:'<path d="m60 6 16 34 36 9-27 26 5 32-30-15-34 15 6-34L8 49l36-9z" fill="url(#face)"/>'
  };
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 120 120">${art[kind]||art.其他}</svg>`;
}

function engraving(){
  const lines = Array.from({length:36},(_,i)=>`<path d="M-15 ${100+i*4} Q86 ${66+i*6} 192 ${130+i*2} T440 ${14+i*5}"/>`);
  return `<svg class="engraving" viewBox="0 0 400 240" preserveAspectRatio="none" aria-hidden="true" fill="none" stroke="currentColor" stroke-width=".6">${lines.join('')}</svg>`;
}
