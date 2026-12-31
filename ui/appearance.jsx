import React, { useEffect, useState } from 'react'
import { Sun, Moon } from 'lucide-react'
import { Panel } from './common'

const key = 'tiltich-appearance'
const system = () => window.matchMedia('(prefers-color-scheme: dark)')
function readMode() {
  try {
    const saved=window.localStorage.getItem(key)
    if (saved==='dark' || saved==='light') return saved
  } catch {}
  return null
}
function apply(mode) {
  document.documentElement.dataset.theme=mode
  document.querySelector('meta[name=theme-color]')?.setAttribute('content',mode==='dark'?'#000000':'#103e30')
}

export function initAppearance(){
  const preferred=system()
  const update=()=>apply(readMode() || (preferred.matches ? 'dark' : 'light'))
  update()
  preferred.addEventListener?.('change',update)
  window.addEventListener('storage', e=>{ if(e.key===key || e.key===null) update() })
}

export function Appearance() {
  const [mode,setMode]=useState(()=>typeof document==='undefined'?'light':document.documentElement.dataset.theme)
  const [temporary,setTemporary]=useState(false)
  useEffect(()=>{
    const root=document.documentElement
    const observer=new MutationObserver(()=>setMode(root.dataset.theme))
    observer.observe(root,{attributes:true,attributeFilter:['data-theme']})
    return ()=>observer.disconnect()
  },[])
  function choose(value) {
    apply(value)
    setMode(value)
    try { window.localStorage.setItem(key,value);setTemporary(false) }
    catch { setTemporary(true) }
  }
  return (
    <Panel title="Appearance" cls="appearance">
      <div className="appearance-row">
        <div><strong>Theme</strong>
          <p>{temporary ? 'This browser only allows a temporary choice.' : 'Choose how Tiltich looks on this device.'}</p>
        </div>
        <div role="group" aria-label="Colour theme" className="theme-picker">
          {[['light','Light',Sun],['dark','Dark',Moon]].map(([value,title,Icon])=>
            <button key={value} type="button" aria-pressed={mode===value} onClick={()=>choose(value)}>
              <Icon size={18} aria-hidden="true"/>{title}
            </button>
          )}
        </div>
      </div>
    </Panel>
  )
}
