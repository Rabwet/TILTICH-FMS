import React from 'react'
import { createLucideIcon } from 'lucide-react'

export const TeaShoot = createLucideIcon('TeaShoot', [
  ['path', { d: 'M12 10Q8 7 12 2Q16 7 12 10V17Q12 20 10 22', key: 'bud' }],
  ['path', { d: 'M12 15Q12 8 22 7Q21 15 12 15Z', key: 'right' }],
  ['path', { d: 'M12 18Q3 18 2 9Q11 10 12 18Z', key: 'left' }],
])

export const Bee = createLucideIcon('Bee', [
  ['path', { d: 'M10 5 8 2m6 3 2-3', key: 'antennae' }],
  ['circle', { cx: 12, cy: 7, r: 3, key: 'head' }],
  ['path', { d: 'M10 9C1 5-1 18 7 15M14 9C23 5 25 18 17 15', key: 'wings' }],
  ['path', { d: 'M10 10C5 13 8 20 12 22C16 20 19 13 14 10M8 13h8M8 17h8', key: 'body' }],
])

export function Brand() {
  return (
    <div className="brand">
      <img width="46" height="46" src="/farm.svg" alt="" />
      <div>
        Tiltich<small>SMART FARM</small>
      </div>
    </div>
  )
}

// A view down the farm road, with the sun behind the ridge at upper right.
export function Valley() {
  const trees = [[19,552,1.4],[64,541,1.06],[94,552,.75],[172,534,.52],[195,535,.72],
    [467,502,.36],[480,502,.5],[492,502,.42],[589,477,.36],[611,478,.58],[626,478,.47],
    [691,454,.56],[710,453,.84],[736,457,.75],[549,646,1.15],[581,641,.86],[604,635,1.52]]
  return (
    <svg className="valley" viewBox="0 0 760 960" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="valley-sky" x2="0" y2="1">
          <stop stopColor="#84b8ad"/><stop offset=".58" stopColor="#f8e5b8"/><stop offset="1" stopColor="#ffbc73"/>
        </linearGradient>
        <linearGradient id="valley-slope" x2=".9" y2=".2">
          <stop stopColor="#497752"/><stop offset="1" stopColor="#c5c960"/>
        </linearGradient>
        <linearGradient id="valley-leaf" x2="0" y2="1">
          <stop stopColor="#44805d"/><stop offset="1" stopColor="#0c4037"/>
        </linearGradient>
        <g id="valley-tree">
          <path d="M-2 1 0-117 3 1" fill="#244737"/>
          <path d="M0-147C-7-134-9-104-13-95Q-10-97-11-90C-18-64-21-20 0-19Q26-19 12-88L9-98 12-96Q6-137 0-147" fill="#215747"/>
          <path d="M0-147Q4-95 1-63L7-72 1-51 0-19Q26-19 12-88L9-98 12-96Q6-137 0-147" fill="#568451"/>
        </g>
        <g id="valley-sprig">
          <path fill="none" stroke="#6ca66a" strokeWidth="3" d="M0 0Q22-44 12-112"/>
          <path fill="#35765a" d="M10-21Q9-66-34-74Q-39-44 10-21M15-61Q17-100-20-110Q-23-82 15-61M15-94Q39-117 14-147Q-5-123 15-94"/>
          <path fill="#71a36a" d="M10-28Q21-70 60-63Q59-40 10-28M16-70Q20-103 50-101Q56-84 16-70"/>
        </g>
      </defs>
      <path fill="url(#valley-sky)" d="M0 0h760v499H0z"/>
      <circle cx="511" cy="332" r="97" fill="#ffdb87"/>
      <circle cx="511" cy="332" r="79" fill="#fff2bb"/>
      <path fill="#fff7da" opacity=".62" d="M0 262q48-22 91-17 51-42 116 0 62 1 88 17ZM760 197q-55-29-113-13-49-9-85 13ZM362 296q49-18 84-3l72 4Z"/>
      <path fill="#b8b681" d="m0 309 64 20 30-4 82 33 119 21 84 15 56-21 57 8 108-37 42 3 118-50v202H0Z"/>
      <path fill="#90a77c" d="M0 328Q105 385 206 375T425 407Q601 382 760 328V517H0Z"/>
      <path fill="#f9d891" opacity=".42" d="M0 387Q252 397 461 426T760 368V516H0Z"/>
      <path fill="#588770" d="M0 362Q102 370 183 412T409 433Q509 436 541 408T760 382V603H0Z"/>
      <path fill="#356f57" d="M0 432Q153 416 312 471T685 462L760 410V624H0Z"/>
      <path fill="#ccca69" d="M760 421Q532 443 388 509T14 584L760 672Z"/>
      <path fill="#9daf50" d="M760 431Q537 456 306 557Q599 515 760 489Z"/>
      <path fill="#779647" d="M760 474Q582 477 199 601L760 700Z"/>
      <path fill="#58823f" d="M760 510Q607 503 301 603L760 705Z"/>
      {trees.slice(5,14).map(([x,y,s])=><use href="#valley-tree" key={x} transform={`translate(${x} ${y}) scale(${s})`}/>)}
      <path fill="#e3c367" d="M0 483Q212 467 459 564T760 571V710H0Z"/>
      <path fill="url(#valley-slope)" d="M0 519Q137 496 334 551Q446 564 582 624L0 803Z"/>
      {trees.slice(0,5).map(([x,y,s])=><use href="#valley-tree" key={x} transform={`translate(${x} ${y}) scale(${s})`}/>)}
      <g transform="translate(217 464)">
        <path fill="#3b693e" d="M-89 91 124 95 211 79 45 70Z"/>
        <path fill="#f4e1a0" d="M0 82V36L40 4 84 38H168V89L78 86Z"/>
        <path fill="#c7a469" d="M0 82V36L40 4 80 38V86Z"/>
        <path fill="#6f4834" d="M105 22V-9H119V29Z"/>
        <path fill="#9c4b32" d="M-10 41 35-1H138L179 41H73L35 9 1 41Z"/>
        <path fill="#d87943" d="M35-1H138L179 36H78Z"/>
        <path fill="#263f32" d="M23 84V47H53V84ZM95 54H111V72H95ZM135 55H151V73H135Z"/>
        <path fill="none" stroke="#dda45d" strokeWidth="2" d="M38 49V82M23 48 53 82M53 48 23 82M103 54V72M143 55V73"/>
      </g>
      <path fill="#f6d176" d="M251 548C102 593 472 573 380 633S199 689 303 744L430 733C275 684 408 688 428 621S165 590 263 548Z"/>
      <path fill="#206346" d="M0 564Q188 579 486 753L0 849Z"/>
      {Array.from({length:8},(_,i)=><path key={i} d={`M0 ${566+i*26} Q${203-i*18} ${607+i*24} ${488-i*42} ${753+i*14}`} fill="none" stroke="#93b055" strokeWidth={5+i*.9}/>)}
      <path fill="#aeba54" d="M760 539Q535 568 270 729L760 842Z"/>
      {trees.slice(14).map(([x,y,s])=><use href="#valley-tree" key={x} transform={`translate(${x} ${y}) scale(${s})`}/>)}
      <path fill="#285e41" d="M760 610Q531 611 150 853L760 880Z"/>
      {Array.from({length:7},(_,i)=><path key={i} d={`M760 ${614+i*28} Q${583+i*17} ${635+i*21} ${149+i*74} 871`} fill="none" stroke="#689445" strokeWidth={9+i*1.5}/>)}
      <path fill="url(#valley-leaf)" d="M0 689Q258 720 426 838L760 710V960H0Z"/>
      <path fill="#103f36" d="M0 766Q262 862 760 789V960H0Z"/>
      {[0,76,125,590,670,720,764].map((x,i)=>
        <use key={x} href="#valley-sprig" transform={`translate(${x} ${844+32*Math.sin(i)}) rotate(${i<3?24:-32}) scale(${1+i%3*.26})`}/>)}
      <path d="M0 779Q300 922 760 757V960H0Z" fill="#103f36"/>
      <g fill="none" stroke="#335844" strokeLinecap="round" strokeWidth="3.5">
        <path d="M249 237q14-4 23 8 7-15 21-17M326 196q9-1 15 6 5-9 15-11M312 262q10-2 15 5 5-10 14-12"/>
      </g>
    </svg>
  )
}

export function Hills() {
  const tree = (x, y, s) => (
    <g transform={'translate(' + x + ',' + y + ') scale(' + s + ')'} key={x}>
      <path d="M-1 0L0-34 2 0" fill="#10392c" />
      <path d="M0-52C-9-29-13-10 0-8C12-9 7-34 0-52" fill="#285941" />
      <path d="M0-52Q3-24 0-8C12-9 7-34 0-52" fill="#143f32" />
    </g>
  )
  return (
    <svg viewBox="0 0 250 180" preserveAspectRatio="xMidYMid slice" className="hills" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#103e30" />
          <stop offset="1" stopColor="#54835d" />
        </linearGradient>
      </defs>
      <path fill="url(#sky)" d="M0 0H250V154H0Z" />
      <circle cx="166" cy="74" r="27" fill="#edbd65" />
      <path
        d="M140 42q6-2 9 3 1-5 7-6M99 60q6-2 10 3 0-6 6-7M116 34q4-1 7 3 1-4 6-5"
        stroke="#a8bf8b"
        fill="none"
        strokeWidth="1.3"
      />
      <path fill="#548966" d="M0 77Q40 60 86 73T143 86Q189 80 250 51V150H0Z" />
      <path fill="#376f50" d="M0 98Q70 73 146 98Q215 77 250 76V158H0Z" />
      <path fill="#89a85c" d="M0 77Q68 74 208 134L250 145V180H0Z" />
      <path fill="#c2ba6a" d="M0 83Q72 79 192 132Q58 85 0 88" />
      {tree(29, 94, 0.85)}
      {tree(42, 95, 1.25)}
      {tree(54, 96, 0.6)}
      <path fill="#bace93" d="M67 98V81L80 70 96 84V105Z" />
      <path fill="#e6d397" d="M95 104V83H121V110Z" />
      <path
        fill="#153f33"
        d="M63 83L79 68H108L124 84H94L79 72 67 83ZM75 87H83V101H75ZM103 88H111V96H103Z"
      />
      <path fill="#22563e" d="M0 93Q56 90 177 136L205 157H0Z" />
      <path fill="#517e40" d="M250 87Q121 99 0 160V180H250Z" />
      {tree(203, 96, 0.6)}
      {tree(215, 94, 0.92)}
      {tree(227, 92, 0.71)}
      <path
        fill="#a4b357"
        d="M250 90Q124 108 33 147Q150 105 250 98M250 106Q166 109 72 152Q176 116 250 115M250 125Q171 123 105 158Q187 130 250 134"
      />
      <path fill="#174b36" d="M0 103Q114 129 162 165Q212 145 250 144V180H0Z" />
      <path fill="#103e30" d="M0 124Q107 157 135 175Q213 150 250 152V180H0Z" />
      <g stroke="#447344" strokeWidth="3" fill="none">
        <path d="M0 109Q66 124 128 155M0 118Q50 131 71 141" />
      </g>
    </svg>
  )
}

function Churn() {
  return (
    <>
      <ellipse cx="65" cy="98" rx="45" ry="5" fill="#bfd4d5" />
      <path
        d="M40 33C9 28 13 56 30 52M83 33C108 29 104 55 88 52"
        fill="none"
        stroke="#5d8194"
        strokeWidth="4"
      />
      <path d="M39 23H81V35L91 47V91Q88 103 29 94V47L39 35Z" fill="#89b2c4" />
      <path d="M39 24H62V37L65 50V97Q35 98 29 91V47L39 35Z" fill="#c3dbe4" />
      <path d="M47 26H54V36L50 49V96L40 95V48L47 36Z" fill="#edf5f6" />
      <path d="M78 27L78 35L86 48V94L91 91V47L81 35V25Z" fill="#507e97" />
      <g stroke="#5d8399" strokeWidth="3.5" strokeLinecap="round" fill="none">
        <path d="M29 48Q55 54 91 48M29 89Q55 95 91 89M38 34Q58 39 82 34M50 16V12Q62 7 70 12V16" />
      </g>
      <ellipse cx="60" cy="20" rx="27" ry="6.5" fill="#577e92" />
      <ellipse cx="59" cy="18" rx="25" ry="5" fill="#aacbda" />
      <path d="M59 58Q42 76 59 82Q76 78 59 58" fill="white" />
      <path
        d="M90 98Q82 88 86 77Q96 85 90 98M91 98Q89 81 104 68Q106 87 91 98M93 98Q106 83 115 86Q109 96 93 98"
        fill="#709884"
      />
    </>
  )
}
function Money() {
  function coin(x, y, w) {
    return (
      <g transform={'translate(' + x + ',' + y + ') scale(' + w + ')'} key={x + '-' + y}>
        <path d="M0 0V9C0 20 62 20 62 9V0" fill="#ce8334" />
        <path d="M4 1V11L12 14V3M18 5V16H27V6M44 5V15L55 12V4" fill="#edaa43" />
        <ellipse cx="31" cy="0" rx="31" ry="8.5" fill="#ffd478" />
        <ellipse cx="31" cy="0" rx="24" ry="5.5" fill="#f5b753" />
      </g>
    )
  }
  return (
    <>
      <ellipse cx="61" cy="96" rx="57" ry="6" fill="#ecd5ac" />
      <path fill="#9ba858" d="M96 80Q93 41 111 32Q119 50 96 80M97 80Q101 64 122 58Q118 76 97 80" />
      {[76, 65, 54, 43, 32].map((y) => coin(14, y, 1))}
      {[85, 75].map((y) => coin(48, y, 0.88))}
      <g transform="translate(87 65) rotate(22)">
        <ellipse rx="22" ry="29" fill="#b56b27" />
        <ellipse cx="-4" rx="22" ry="29" fill="#ffce68" />
        <ellipse cx="-4" rx="17" ry="24" stroke="#e59935" strokeWidth="2" fill="#f3b14d" />
        <path
          d="M-12 0H-4Q-7-12-15-10ZM-3-1Q-3-14 10-15Q7-4-3-1M-4 0V14"
          fill="#a5652c"
          stroke="#a5652c"
          strokeWidth="2"
        />
      </g>
    </>
  )
}
function Cow() {
  return (
    <>
      <path fill="#a76846" d="M39 38Q15 28 17 11Q30 26 44 25M86 38Q111 28 107 11Q95 26 81 25" />
      <path fill="#493a36" d="M40 36Q18 19 0 30Q12 56 37 52M82 36Q104 20 124 30Q111 58 83 51" />
      <path fill="#d9957a" d="M35 44Q21 33 8 34Q17 45 35 44M91 44Q107 32 117 34Q106 45 91 44" />
      <path fill="#fffaf0" d="M28 41C29 12 92 11 96 40Q98 54 82 89Q61 104 42 88Q27 63 28 41" />
      <path
        fill="#463835"
        d="M28 43Q26 24 48 21C66 31 43 37 53 52Q54 63 42 62L35 71Q29 61 28 43M94 35C79 27 67 52 75 59L86 72Q101 45 94 35"
      />
      <path fill="#56453c" d="M45 25Q57 8 76 16L70 19Q84 18 88 30Q71 20 67 29L64 26Q57 36 45 33L50 29Z" />
      {[44, 81].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="50" rx="4" ry="5.5" fill="#201e1b" />
          <circle cx={x - 1} cy="48" r="1.8" fill="#fff" />
        </g>
      ))}
      <ellipse cx="62" cy="84" rx="24" ry="16.5" fill="#c98170" />
      <ellipse cx="62" cy="81" rx="24" ry="14" fill="#eca68e" />
      <g fill="#784235">
        <ellipse cx="50" cy="81" rx="3" ry="4.4" />
        <ellipse cx="74" cy="81" rx="3" ry="4.4" />
      </g>
      <path d="M98 48V62H109V48L103 43Z" fill="#ecb857" />
    </>
  )
}
export function Illustration({ kind }) {
  return (
    <svg className="art" aria-hidden="true" viewBox="0 0 124 110">
      {[<Churn />, <TeaShoot x={7} size={110} color="#316438" />, <Money />, <Cow />][kind]}
    </svg>
  )
}
