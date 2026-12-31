import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Copy, Mail, MessageCircle, Monitor, Moon, Sun, X } from "lucide-react";
import css from "./public-navigation.css?inline";

export type Appearance = "light" | "dark" | "system";
type Entry = { label: string; note?: string; href?: string; run?: () => void };
type Group = { label: string; items: Entry[] };
type Panel = "menu" | "share" | "theme" | null;
type Props = {
  brand: string; logo: string; home: Entry; access: Entry;
  desktop: (Entry | Group)[]; heading: string; mobile: Entry[]; highlight?: Entry; secondary: Entry[];
  storage: string; initial?: Appearance; onTheme?: (value: Appearance) => void;
  overlap?: boolean; institutional?: boolean; publicPath?: string; skip?: string; route?: string;
};

const themes = [
  { value: "light", label: "Claro", Icon: Sun },
  { value: "dark", label: "Escuro", Icon: Moon },
  { value: "system", label: "Sistema", Icon: Monitor },
] as const;

function readMode(key: string, initial: Appearance): Appearance {
  try {
    const value = localStorage.getItem(key);
    if (value === "dark" || value === "light" || value === "system") return value;
  } catch { /* A seleção continua disponível nesta página. */ }
  return initial;
}

export function PublicHeader(props: Props) {
  const { brand, logo, home, access, desktop, mobile, secondary, institutional, storage, initial = "light" } = props;
  const [panel, setPanel] = useState<Panel>(null);
  const [theme, setTheme] = useState<Appearance>(initial);
  const [dark, setDark] = useState(false);
  const [ready, setReady] = useState(false);
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState<"idle"|"done"|"manual">("idle");
  const root = useRef<HTMLElement>(null);
  const onTheme = useRef(props.onTheme);
  onTheme.current = props.onTheme;
  const menu = panel === "menu";
  const close = () => {
    setPanel(null);
    root.current?.querySelectorAll("details[open]").forEach(item => item.removeAttribute("open"));
  };
  const button = (name: Panel) => root.current?.querySelector<HTMLButtonElement>('[data-panel="'+name+'"]');
  const toggle = (next: Panel) => {
    close();
    if (panel !== next) setPanel(next);
  };
  useEffect(() => {
    const system = matchMedia("(prefers-color-scheme: dark)");
    const refresh = () => {
      const mode = readMode(storage, initial);
      apply(mode);
    };
    function apply(mode: Appearance) {
      const night = mode === "dark" || (mode === "system" && system.matches);
      document.documentElement.classList.toggle("dark", night);
      document.documentElement.style.colorScheme = night ? "dark" : "light";
      setTheme(mode);
      setDark(night);
      onTheme.current?.(mode);
    }
    const sync = (event: StorageEvent) => { if (!event.key || event.key === storage) refresh(); };
    const change = (event: Event) => apply((event as CustomEvent<Appearance>).detail);
    refresh();
    setReady(true);
    window.addEventListener("storage", sync);
    window.addEventListener("b2b:theme", change);
    system.addEventListener("change", refresh);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("b2b:theme", change);
      system.removeEventListener("change", refresh);
    };
  }, [storage, initial]);
  useEffect(() => {
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const resize = matchMedia("(max-width: 1100px)");
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    window.addEventListener("hashchange", close);
    resize.addEventListener("change", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("hashchange", close);
      resize.removeEventListener("change", close);
    };
  }, []);
  useEffect(() => { close(); }, [props.route]);
  useEffect(() => {
    if (panel === "share" || panel === "theme") {
      root.current?.querySelector<HTMLButtonElement>(".bn-pop button[aria-pressed=true],.bn-copy")?.focus({preventScroll:true});
    }
  }, [panel]);
  const choose = (value: Appearance) => {
    try { localStorage.setItem(storage, value); } catch { /* A preferência só vale nesta página. */ }
    window.dispatchEvent(new CustomEvent("b2b:theme", {detail:value}));
    close();
    button("theme")?.focus({preventScroll:true});
  };

  // Only editorial pages can share paths. Never share an account or invitation URL.
  async function share() {
    close();
    if (panel === "share") return;
    const page = new URL("/", institutional ? "https://www.b2bconsulting.com.br" : location.origin);
    if (institutional || props.publicPath === location.pathname) {
      page.pathname = location.pathname;
      const id = location.hash.slice(1);
      if (/^[\w-]+$/.test(id) && document.getElementById(id)) page.hash = id;
    }
    if (typeof navigator.share === "function") {
      try { await navigator.share({ title: document.title, url: page.href }); return; }
      catch (error) { if ((error as Error)?.name === "AbortError" || (institutional && page.pathname !== location.pathname)) return; }
    }
    setCopied("idle");
    setUrl(page.href);
    setPanel("share");
  }
  function item(entry: Entry, cls = "", withArrow = false, showNote = false) {
    const body = <><span>{entry.label}{showNote && entry.note && <small>{entry.note}</small>}</span>{withArrow && <ArrowUpRight size={17} aria-hidden="true"/>}</>;
    return entry.href
      ? <a key={entry.label} className={cls} href={entry.href} onClick={close}>{body}</a>
      : <button key={entry.label} type="button" className={cls} onClick={() => { close(); entry.run?.(); }}>{body}</button>;
  }
  const mark = <img src={logo} className="bn-logo" alt={brand} width={240} height={100}/>;
  const enter = <>{access.label}<span aria-hidden="true"><svg width="14" height="14" viewBox="-7 -7 14 14" fill="none"><path d="M-4.583 4.583 L4.583 -4.583 M-3.333 -4.583 H4.583 V3.333" stroke="#0C1E32" strokeWidth="1.667" strokeLinecap="round" strokeLinejoin="round"/></svg></span></>;
  return <header ref={root} className={"bn-head"+(props.overlap?" bn-over":"")+(institutional?" bn-firm":"")} data-testid="site-header" onKeyDown={e=>{
    if(e.key!=="Escape") return;
    const active=root.current?.querySelector("details[open] summary") as HTMLElement|null;
    (panel ? button(panel) : active)?.focus({preventScroll:true});
    close();
  }}>
    <style>{css}</style>
    {props.skip && <a className="bn-skip" href={props.skip}>Ir para o conteúdo</a>}
    <div className="bn-row">
      {home.href ? <a className="bn-brand" href={home.href} aria-label={home.label} onClick={close}>{mark}</a>
        : <button type="button" className="bn-brand" aria-label={home.label} onClick={()=>{close();home.run?.();}}>{mark}</button>}
      <div className="bn-desktop" role="navigation" aria-label="Navegação principal">
        {desktop.map(entry=>"items" in entry ?
          <details key={entry.label} onToggle={e=>{
            if(!e.currentTarget.open)return;
            setPanel(null);
            for(const el of root.current?.querySelectorAll("details[open]") || []) if(el!==e.currentTarget) el.removeAttribute("open");
          }}>
            <summary>{entry.label}</summary>
            <div className="bn-dropdown">{entry.items.map(opt=>item(opt,"",true,true))}</div>
          </details> : item(entry))}
      </div>
      {access.href ? <a className="bn-access" href={access.href} onClick={close}>{enter}</a>
        : <button type="button" className="bn-access" onClick={()=>{close();access.run?.();}}>{enter}</button>}
      <span className="bn-line" aria-hidden="true"/>
      <button className="bn-control" data-panel="theme" type="button" title="Aparência" aria-label="Alternar tema" aria-haspopup="dialog" aria-expanded={panel==="theme"} aria-controls={panel==="theme"?"bn-appearance":undefined} onClick={()=>toggle("theme")}>
        {dark?<Moon size={21} strokeWidth={1.7}/>:<Sun size={22} strokeWidth={1.7}/>}
      </button>
      <button className="bn-control" data-panel="share" type="button" aria-label="Compartilhar esta página" data-testid={ready?"share-ready":undefined} aria-expanded={panel==="share"} aria-haspopup="dialog" aria-controls={panel==="share"?"share-panel":undefined} onClick={share}>
        <svg width="24" height="24" viewBox="-12 -12 24 24" fill="none" aria-hidden="true"><path d="M-4.15 -6.5L0 -10.65L4.15 -6.5M0 -10.65V2.4 M-4.2 -2.4H-6.65Q-8.8 -2.4 -8.8 -.25V8.5Q-8.8 10.65 -6.65 10.65H6.65Q8.8 10.65 8.8 8.5V-.25Q8.8 -2.4 6.65 -2.4H4.2" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </button>
      <button type="button" id="menu-toggle" className="bn-control bn-toggle" data-panel="menu" aria-label={menu?"Fechar menu":"Abrir menu"} aria-expanded={menu} aria-controls={menu?"mobile-navigation":undefined} data-testid={ready?"menu-ready":undefined} onClick={()=>toggle("menu")}>
        {menu?<X size={22}/>:<svg width="24" height="24" viewBox="-12 -12 24 24" fill="none" aria-hidden="true"><path d="M-10 -6.5H10 M-10 0H10 M-10 6.5H10" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round"/></svg>}
      </button>
      {panel==="theme" && <div id="bn-appearance" className="bn-pop" role="dialog" aria-label="Aparência">
        <p>Aparência</p>
        {themes.map(({value,label,Icon})=><button type="button" key={value} aria-pressed={value===theme} onClick={()=>choose(value)}><Icon size={18}/>{label}{value===theme && <Check className="bn-check" size={17}/>}</button>)}
      </div>}
      {panel==="share" && <div id="share-panel" className="bn-pop" role="dialog" aria-label="Opções de compartilhamento">
        <button className="bn-copy" type="button" onClick={async()=>{try{await navigator.clipboard.writeText(url);setCopied("done");}catch{setCopied("manual");}}}>
          {copied==="done"?<Check size={18}/>:<Copy size={18}/>}<span aria-live="polite">{copied==="done"?"Link copiado":"Copiar link"}</span>
        </button>
        {copied==="manual" && <input autoFocus readOnly aria-label="Link para copiar" value={url} onFocus={e=>e.currentTarget.select()} onClick={e=>e.currentTarget.select()}/>}
        <a href={"https://wa.me/?text="+encodeURIComponent(document.title+" "+url)} target="_blank" rel="noreferrer"><MessageCircle size={18}/>WhatsApp</a>
        <a href={"mailto:?subject="+encodeURIComponent(document.title)+"&body="+encodeURIComponent(url)}><Mail size={18}/>E-mail</a>
      </div>}
    </div>
    {menu && <div role="navigation" aria-label="Navegação móvel" id="mobile-navigation" className="bn-mobile">
      <p>{props.heading}</p>
      {mobile.map(entry=>item(entry,"bn-main",true,true))}
      {props.highlight && item(props.highlight,"bn-main bn-highlight",true)}
      <div className="bn-secondary">{secondary.map(entry=>item(entry))}</div>
    </div>}
  </header>;
}
