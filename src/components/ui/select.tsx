
import * as React from 'react'

type SelectCtxType = {
  value?: string
  onValueChange?: (v:string)=>void
  options: {value:string, label:React.ReactNode}[]
  registerOption: (o:{value:string, label:React.ReactNode})=>void
}
const SelectCtx = React.createContext<SelectCtxType | null>(null)

export const Select: React.FC<{value?:string, onValueChange?:(v:string)=>void, children:React.ReactNode}> = ({value, onValueChange, children})=>{
  const [options, setOptions] = React.useState<{value:string,label:React.ReactNode}[]>([])
  const registerOption = (o:{value:string,label:React.ReactNode})=>{
    setOptions((prev)=>{
      if(prev.find(p=>p.value===o.value && p.label===o.label)) return prev
      return [...prev, o]
    })
  }
  return <SelectCtx.Provider value={{value, onValueChange, options, registerOption}}>
    {children}
  </SelectCtx.Provider>
}

export const SelectTrigger: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({children})=>{
  const ctx = React.useContext(SelectCtx)!
  return <select className="select" value={ctx.value ?? ''} onChange={(e)=> ctx.onValueChange && ctx.onValueChange(e.target.value)}>
    {ctx.options.map((o)=> <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>
}

export const SelectValue: React.FC<{placeholder?:string}> = ()=> null

export const SelectContent: React.FC<{children:React.ReactNode}> = ({children})=>{
  return <>{children}</>
}

export const SelectItem: React.FC<{value:string, children:React.ReactNode}> = ({value, children})=>{
  const ctx = React.useContext(SelectCtx)!
  React.useEffect(()=>{ ctx.registerOption({value, label: children}) }, [String(value), children])
  return null
}
