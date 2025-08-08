
import * as React from 'react'

export const Dialog: React.FC<{open?:boolean, onOpenChange?:(o:boolean)=>void, children:React.ReactNode}> = ({open, onOpenChange, children})=> {
  return <div data-open={open ? 'true':'false'} style={{display:'contents'}}>{React.Children.map(children, (child)=> {
    // just render children; DialogContent/Trigger handle behavior
    return child
  })}</div>
}

export const DialogTrigger: React.FC<{asChild?:boolean, children:any}> = ({asChild, children})=>{
  // Parent controls open; we simply pass through.
  return React.cloneElement(children, { onClick: (e:any)=> children.props.onClick ? children.props.onClick(e) : null })
}

export const DialogContent: React.FC<{children:React.ReactNode}> = ({children})=>{
  // Naive content that shows always; parent controls via conditional rendering
  return <div className="dialog-overlay"><div className="dialog-content">{children}</div></div>
}

export const DialogHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = (p)=> <div {...p}/>
export const DialogFooter: React.FC<React.HTMLAttributes<HTMLDivElement>> = (p)=> <div style={{display:'flex', justifyContent:'flex-end', gap:'0.5rem', marginTop:'0.5rem'}} {...p}/>
export const DialogTitle: React.FC<React.HTMLAttributes<HTMLDivElement>> = (p)=> <div style={{fontWeight:600, fontSize:'1.125rem'}} {...p}/>
