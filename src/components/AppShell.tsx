import { BarChart3, BookOpenCheck, Grid3x3, BrainCircuit, FileUp, Globe, HelpCircle, Home, LogOut, Menu, Search, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { useAuth } from '../contexts/AuthContext';
import { SCHOOL_NAME } from '../lib/constants';
import { SCHOOL_LOGO_DATA_URI } from '../lib/schoolLogo';

const teacherLinks = [
  { to: '/guru', label: 'Dashboard', icon: Home, end: true },
  { to: '/guru/pengisian', label: 'Pengisian AR / UASA', icon: BookOpenCheck },
  { to: '/guru/import', label: 'Import Data', icon: FileUp },
  { to: '/guru/analisis', label: 'Analisis Akademik', icon: BarChart3 },
  { to: '/guru/mpt4', label: 'Analisis MPT4', icon: Grid3x3 },
  { to: '/guru/pbd', label: 'Analisis PBD', icon: Search },
  { to: '/guru/kecerdasan', label: 'Kecerdasan Pelbagai', icon: BrainCircuit },
  { to: '/guru/panduan', label: 'Panduan', icon: HelpCircle }
];

function Crest({ compact = false }: { compact?: boolean }) {
  const size = compact ? 58 : 72;
  return <span aria-hidden="true" style={{
    width: size,
    height: size,
    flex: '0 0 auto',
    display: 'grid',
    placeItems: 'center',
    position: 'relative',
    overflow: 'visible'
  }}>
    <img
      src={SCHOOL_LOGO_DATA_URI}
      alt=""
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        objectFit: 'contain',
        background: 'transparent',
        border: 0,
        borderRadius: 0,
        padding: 0,
        boxShadow: 'none',
        filter: 'none'
      }}
    />
  </span>;
}

function Brand({ teacher = false }: { teacher?: boolean }) {
  return <div className="brand pristine-brand">
    <Crest />
    <div className="brand-copy"><strong>{SCHOOL_NAME}</strong><small>{teacher ? 'Sistem Pengurusan Akademik dan Pentaksiran · Akses Guru' : 'Sistem Pengurusan Akademik dan Pentaksiran'}</small></div>
  </div>;
}

export function PublicShell() {
  return <div className="app-root pristine-root">
    <header className="topbar pristine-topbar">
      <Link to="/" aria-label={SCHOOL_NAME}><Brand /></Link>
      <Link className="btn btn-ghost" to="/guru"><ShieldCheck size={16}/> Akses Guru</Link>
    </header>
    <main className="public-main"><Outlet /></main>
    <footer className="footer">© {new Date().getFullYear()} {SCHOOL_NAME} • Sistem Pengurusan Akademik dan Pentaksiran</footer>
  </div>;
}

export function TeacherShell() {
  const { signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const navItems = (onPick?: () => void) => <>
    <Link to="/" className="side-link" onClick={onPick}><Globe size={18}/><span>Laman Utama</span></Link>
    {teacherLinks.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} onClick={onPick} className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
      <Icon size={18}/><span>{label}</span>
    </NavLink>)}
  </>;
  return <div className="teacher-layout pristine-root">
    <aside className="sidebar pristine-sidebar">
      <Link to="/" className="sidebar-brand-link" aria-label="Laman Utama"><Brand teacher /></Link>
      <div className="school-motto" aria-label="Cergas Punca Cerdas"><span>CERGAS</span><span>PUNCA</span><span>CERDAS</span></div>
      <nav className="side-nav">{navItems()}</nav>
      <button className="side-link logout" onClick={() => signOut()}><LogOut size={18}/> Log Keluar</button>
    </aside>
    <div className="teacher-content">
      <header className="mobile-teacher-bar">
        <button type="button" className="icon-button mobile-menu-button" aria-label="Menu" onClick={() => setMenuOpen((v) => !v)}>{menuOpen ? <X size={20}/> : <Menu size={20}/>}</button>
        <Link to="/" aria-label="Laman Utama" style={{display:'flex',alignItems:'center',gap:12,minWidth:0,textDecoration:'none'}}><Crest compact/><span style={{fontWeight:800,color:'#fff',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{SCHOOL_NAME}</span></Link>
        <button className="icon-button" aria-label="Log Keluar" onClick={() => signOut()}><LogOut size={17}/></button>
      </header>
      {menuOpen && <nav className="mobile-nav-drawer">{navItems(() => setMenuOpen(false))}</nav>}
      <main className="teacher-main"><Outlet /></main>
    </div>
  </div>;
}
