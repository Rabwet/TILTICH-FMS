import React from 'react'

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
function Leaves() {
  return (
    <>
      <path
        d="M29 100Q58 75 76 18M49 78Q84 62 95 62M55 72L31 47"
        stroke="#46724a"
        strokeWidth="3.5"
        fill="none"
      />
      <path d="M57 73C64 46 40 36 15 29Q11 68 57 73" fill="#68a054" />
      <path d="M57 73Q39 41 15 29Q11 68 57 73" fill="#35784a" />
      <path d="M62 57C56 23 88 15 93 5C102 37 89 54 62 57" fill="#96b94e" />
      <path d="M62 57Q85 31 93 5C102 37 89 54 62 57" fill="#599246" />
      <path d="M47 79Q69 45 118 52Q103 93 47 79" fill="#4f9751" />
      <path d="M47 79Q69 65 118 52Q103 93 47 79" fill="#287046" />
      <path d="M37 93Q18 70 4 73Q11 93 37 93" fill="#8bb555" />
      <path d="M38 93Q74 81 97 101Q58 109 38 93" fill="#639e4d" />
      <g fill="none" stroke="#d6e9a8" strokeWidth="1.3">
        <path d="M58 73Q42 51 22 36M51 64L36 60M43 54L42 46M62 57Q81 32 90 14M77 36L76 27M69 48L82 43M49 78Q76 64 106 56M70 68L84 72M82 64L90 57M40 93L86 99" />
      </g>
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
      {[<Churn />, <Leaves />, <Money />, <Cow />][kind]}
    </svg>
  )
}
