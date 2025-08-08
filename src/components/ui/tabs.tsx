
import * as React from 'react'

type TabsContextType = { value: string, setValue: (v:string)=>void }
const TabsCtx = React.createContext<TabsContextType | null>(null)

export const Tabs: React.FC<{defaultValue:string, children:React.ReactNode}> = ({defaultValue, children})=>{
  const [value,setValue] = React.useState(defaultValue)
  return <TabsCtx.Provider value={{value,setValue}}>{children}</TabsCtx.Provider>
}
export const TabsList: React.FC<React.HTMLAttributes<HTMLDivElement>> = (p)=> <div className={'tabs-list'} {...p}/>
export const TabsTrigger: React.FC<{value:string, children:React.ReactNode}> = ({value, children})=>{
  const ctx = React.useContext(TabsCtx)!
  return <button className="tabs-trigger" data-active={ctx.value===value} onClick={()=>ctx.setValue(value)}>{children}</button>
}
export const TabsContent: React.FC<{value:string, children:React.ReactNode}> = ({value, children})=>{
  const ctx = React.useContext(TabsCtx)!
  if(ctx.value!==value) return null
  return <div>{children}</div>
}
