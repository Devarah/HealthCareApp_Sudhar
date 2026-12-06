"use client";

import { useEffect, useState } from "react";
import { checkSupabaseConnection, supabase } from "../lib/superbase";
import {
  getCurrentSupabaseProfile,
  signInWithSupabase,
  signOutFromSupabase,
  type SupabaseProfile,
} from "../lib/supabase-auth";

type Role = SupabaseProfile["role"];
type View = "overview" | "appointments" | "records" | "messages" | "people";

const doctors = [
  { name: "Dr. Nisha Rao", specialty: "Internal Medicine", initials: "NR", color: "mint", next: "Today, 4:30 PM" },
  { name: "Dr. Ayaan Mehta", specialty: "Cardiology", initials: "AM", color: "coral", next: "Mon, 9:15 AM" },
  { name: "Dr. Meera Shah", specialty: "Dermatology", initials: "MS", color: "sand", next: "Tue, 11:00 AM" },
];

const navItems: { id: View; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "⌂" },
  { id: "appointments", label: "Appointments", icon: "□" },
  { id: "records", label: "Medical records", icon: "▤" },
  { id: "messages", label: "Messages", icon: "○" },
  { id: "people", label: "Care network", icon: "♧" },
];

export default function Home() {
  const [authenticated, setAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [role, setRole] = useState<Role>("patient");
  const [profileName, setProfileName] = useState("");
  const [view, setView] = useState<View>("overview");
  const [bookingOpen, setBookingOpen] = useState(false);
  const [booked, setBooked] = useState(false);
  const [toast, setToast] = useState("");
  const [logoUrl, setLogoUrl] = useState("");

  useEffect(() => {
    let active = true;

    getCurrentSupabaseProfile()
      .then((profile) => {
        if (!active || !profile) return;
        setRole(profile.role);
        setProfileName(profile.full_name || profile.email);
        setAuthenticated(true);
      })
      .catch(() => signOutFromSupabase())
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && active) {
        setAuthenticated(false);
        setProfileName("");
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const person = profileName || (role === "patient" ? "Patient" : role === "doctor" ? "Clinician" : "Administrator");
  const visibleNav = role === "admin" ? navItems.filter(item => item.id !== "records") : navItems;
  const flash = (message: string) => { setToast(message); window.setTimeout(() => setToast(""), 2600); };

  if (authLoading) return <main className="login-page">Restoring your secure session…</main>;

  if (!authenticated) return <>
    <LoginScreen onLogin={(profile) => { setRole(profile.role); setProfileName(profile.full_name || profile.email); setView("overview"); setAuthenticated(true); }} />
    <SupabaseConnectionStatus />
  </>;

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <Brand logoUrl={logoUrl} />
        <nav aria-label="Main navigation">
          {visibleNav.map((item) => (
            <button key={item.id} className={view === item.id ? "nav-item active" : "nav-item"} onClick={() => setView(item.id)}>
              <span className="nav-icon">{item.icon}</span>{item.label}
              {item.id === "messages" && <span className="badge">2</span>}
            </button>
          ))}
        </nav>
        <div className="side-card">
          <div className="pulse">⌁</div>
          <strong>Care, wherever you are.</strong>
          <p>Secure virtual consultations are available from any device.</p>
          <button onClick={() => { setView("appointments"); setBookingOpen(true); }}>Book virtual visit <span>↗</span></button>
        </div>
        <div className="sidebar-bottom">
          <button className="nav-item"><span className="nav-icon">?</span>Help center</button>
          <button className="nav-item"><span className="nav-icon">⚙</span>Settings</button>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <Brand logoUrl={logoUrl} mobile />
          <div className={`session-role ${role}`}><span>{role === "patient" ? "Patient portal" : role === "doctor" ? "Clinical portal" : "Admin portal"}</span></div>
          <div className="top-actions"><button className="icon-button" aria-label="Notifications">♢<span className="notification-dot" /></button><div className="avatar small">{person.split(" ").map(x => x[0]).join("").slice(0,2)}</div><div className="account"><strong>{person}</strong><span>{role === "doctor" ? "Clinical portal" : role === "admin" ? "Operations Admin" : "Patient portal"}</span></div><button className="logout-button" onClick={() => { void signOutFromSupabase(); setAuthenticated(false); }}>Sign out</button></div>
        </header>

        <div className="content">
          {view === "overview" && role === "patient" && <PatientOverview name={person} onBook={() => setBookingOpen(true)} onNavigate={setView} flash={flash} booked={booked} />}
          {view === "overview" && role === "doctor" && <DoctorOverview flash={flash} onNavigate={setView} />}
          {view === "overview" && role === "admin" && <AdminOverview flash={flash} onNavigate={setView} logoUrl={logoUrl} setLogoUrl={setLogoUrl} />}
          {view === "appointments" && <Appointments role={role} onBook={() => setBookingOpen(true)} booked={booked} flash={flash} />}
          {view === "records" && <Records role={role} flash={flash} />}
          {view === "messages" && <Messages role={role} flash={flash} />}
          {view === "people" && <CareNetwork role={role} flash={flash} />}
        </div>
      </section>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {visibleNav.slice(0,4).map(item => <button key={item.id} onClick={() => setView(item.id)} className={view === item.id ? "active" : ""}><span>{item.icon}</span>{item.label.split(" ")[0]}</button>)}
      </nav>

      {bookingOpen && <BookingModal onClose={() => setBookingOpen(false)} onConfirm={() => { setBooked(true); setBookingOpen(false); flash("Appointment request sent to Dr. Nisha Rao"); }} />}
      {toast && <div className="toast"><span>✓</span>{toast}</div>}
    </main>
  );
}

function SupabaseConnectionStatus() {
  const [status, setStatus] = useState<"checking" | "connected" | "unavailable">("checking");

  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        const connected = await checkSupabaseConnection();
        if (active) setStatus(connected ? "connected" : "unavailable");
      } catch {
        if (active) setStatus("unavailable");
      }
    })();

    return () => { active = false; };
  }, []);

  const label = status === "connected"
    ? "Supabase database connected"
    : status === "checking"
      ? "Checking Supabase database..."
      : "Supabase database unavailable; check setup";

  return <div
    role="status"
    aria-live="polite"
    style={{ position: "fixed", right: 16, bottom: 16, zIndex: 20, padding: "8px 12px", background: "#fff", border: "1px solid #d5dfdc", borderRadius: 6, color: "#253b37", fontSize: 12 }}
  >
    {label}
  </div>;
}

function LoginScreen({onLogin}:{onLogin:(profile:SupabaseProfile)=>void}){
  const [selectedRole,setSelectedRole]=useState<Role>("patient");
  const [identifier,setIdentifier]=useState("");
  const [password,setPassword]=useState("");
  const [showPassword,setShowPassword]=useState(false);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const accounts={patient:{title:"Patient portal",copy:"Sign in with the email registered to your patient account.",email:"",mobile:"",password:"",icon:"P"},doctor:{title:"Doctor portal",copy:"Sign in with your hospital email.",email:"",mobile:"",password:"",icon:"D"},admin:{title:"Admin portal",copy:"Sign in with your hospital email.",email:"",mobile:"",password:"",icon:"A"}};
  const account=accounts[selectedRole];
  const changeRole=(role:Role)=>{setSelectedRole(role);setIdentifier("");setPassword("");setError("");};
  const submit=async(e:React.FormEvent)=>{e.preventDefault();setError("");const clean=identifier.trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)){setError("Enter the email address registered to your account.");return}setLoading(true);try{const profile=await signInWithSupabase(clean,password);if(profile.role!==selectedRole){await signOutFromSupabase();setError(`This account belongs to the ${profile.role} portal. Select that portal and try again.`);return}onLogin(profile)}catch(loginError){setError(loginError instanceof Error?loginError.message:"Sign-in failed. Please try again.")}finally{setLoading(false)}};
  const fillSample=()=>{setIdentifier("");setPassword("");setError("");};
  return <main className="login-page"><section className="login-story"><div className="login-brand"><span className="brand-mark">✿</span><span className="brand-name">Lotus <b>Hospital</b></span></div><div className="story-copy"><p className="eyebrow">CONNECTED CARE PLATFORM</p><h1>One hospital.<br/>Every care journey.</h1><p>Secure access designed around the way patients, clinicians, and hospital teams work.</p></div><div className="trust-row"><div><b>24/7</b><span>Care access</span></div><div><b>256-bit</b><span>Encryption</span></div><div><b>Audited</b><span>Role access</span></div></div><div className="privacy-caption">⌾ Protected health information · Access is monitored and logged</div></section><section className="login-panel"><div className="login-box"><div className="login-heading"><span>WELCOME TO LOTUS HOSPITAL</span><h2>Sign in to your portal</h2><p>Use your email or 10-digit mobile number. Do not include a country code.</p></div><div className="login-roles" role="tablist" aria-label="Select your portal">{(["patient","doctor","admin"] as Role[]).map(r=><button type="button" role="tab" aria-selected={selectedRole===r} key={r} onClick={()=>changeRole(r)} className={selectedRole===r?"selected":""}><span>{r[0].toUpperCase()}</span><b>{r[0].toUpperCase()+r.slice(1)}</b></button>)}</div><div className="selected-role-intro"><span className={`role-seal ${selectedRole}`}>{account.icon}</span><div><b>{account.title}</b><p>{account.copy}</p></div></div><form className="login-form" onSubmit={submit}><label>Email or mobile number<input required inputMode="email" autoComplete="username" value={identifier} onChange={e=>{setIdentifier(e.target.value);setError("");}} placeholder="Email or 10-digit mobile number"/></label><span className="country-hint">For mobile login, enter 10 digits only — example: 9876543210</span><label>Password<div className="password-field"><input required autoComplete="current-password" type={showPassword?"text":"password"} value={password} onChange={e=>{setPassword(e.target.value);setError("");}} placeholder="Enter your password"/><button type="button" onClick={()=>setShowPassword(!showPassword)}>{showPassword?"Hide":"Show"}</button></div></label>{error&&<div className="login-error" role="alert"><span>!</span>{error}</div>}<div className="login-options"><label><input type="checkbox"/> Remember this device</label><button type="button">Forgot password?</button></div><button className="primary login-submit" disabled={loading} type="submit">{loading?"Verifying account…":`Sign in to ${account.title}`} <span>{loading?"":"→"}</span></button></form>{selectedRole==="patient"&&<button className="otp-button" onClick={()=>{setIdentifier(account.mobile);setPassword(account.password);setError("");}}>Use mobile number</button>}<p className="login-help">Need help signing in? <button>Contact support</button></p><div className="demo-note sample-account"><div><b>Sample {selectedRole} account</b><span>Email: {account.email}</span><span>Mobile: {account.mobile}</span><span>Password: {account.password}</span></div><button onClick={fillSample}>Use sample account</button></div></div></section></main>
}

function SectionHead({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: React.ReactNode }) {
  return <div className="section-head"><div>{eyebrow && <span>{eyebrow}</span>}<h2>{title}</h2></div>{action}</div>;
}

function PatientOverview({ name, onBook, onNavigate, flash, booked }: { name: string; onBook: () => void; onNavigate: (v: View) => void; flash: (s:string)=>void; booked:boolean }) {
  return <>
    <div className="welcome-row"><div><p className="eyebrow">SATURDAY, 08 AUGUST</p><h1>Good morning, {name}.</h1><p>Here’s what’s happening with your care today.</p></div><button className="primary" onClick={onBook}><span>＋</span> Book appointment</button></div>
    <div className="dashboard-grid">
      <section className="next-card dark-card">
        <div className="card-top"><span className="pill light">NEXT APPOINTMENT</span><button aria-label="More appointment options">•••</button></div>
        <div className="appointment-date"><div><strong>{booked ? "12" : "08"}</strong><span>{booked ? "AUG" : "AUG"}</span></div><i></i><div><h3>{booked ? "Follow-up consultation" : "Annual wellness review"}</h3><p>{booked ? "4:30 – 5:00 PM" : "10:30 – 11:00 AM"} · Virtual visit</p></div></div>
        <div className="doctor-line"><div className="avatar mint">NR</div><div><strong>Dr. Nisha Rao</strong><span>Internal Medicine</span></div><button onClick={() => flash("Joining room will open 10 minutes before your visit")}>Join waiting room <span>↗</span></button></div>
      </section>
      <section className="vitals-card card"><div className="card-top"><div><span className="pill coral">LATEST VITALS</span><p>Updated 2 days ago</p></div><button onClick={() => flash("Vitals entry opened")}>＋ Add</button></div><div className="vitals"><div><span>HEART RATE</span><strong>72 <small>bpm</small></strong><em>↘ 3%</em></div><div><span>BLOOD PRESSURE</span><strong>118/76</strong><em className="steady">Stable</em></div><div><span>WEIGHT</span><strong>61.4 <small>kg</small></strong><em>↘ 0.6</em></div></div><div className="sparkline"><i/><i/><i/><i/><i/><i/><i/></div></section>
      <section className="records-card card"><SectionHead title="Recent records" action={<button className="text-link" onClick={() => onNavigate("records")}>View all →</button>} /><div className="record-list"><Record color="coral" icon="▦" title="Complete blood count" meta="Lab report · 04 Aug 2026" status="Reviewed"/><Record color="mint" icon="▤" title="Consultation summary" meta="Dr. Nisha Rao · 28 Jul 2026" status="New"/><Record color="sand" icon="⌁" title="Chest X-ray" meta="Imaging · 14 Jul 2026" status="Reviewed"/></div></section>
      <section className="tasks-card card"><SectionHead title="For you" /><div className="task-progress"><strong>2 of 3</strong><span>done</span><div><i /></div></div><label><input type="checkbox" defaultChecked/><span><b>Upload prior lab results</b><small>Completed today</small></span></label><label><input type="checkbox"/><span><b>Complete pre-visit check-in</b><small>Due today · 5 min</small></span></label><label><input type="checkbox"/><span><b>Confirm insurance details</b><small>Due 10 Aug</small></span></label></section>
    </div>
    <div className="quick-section"><SectionHead eyebrow="QUICK ACCESS" title="How can we help?"/><div className="quick-grid"><Quick icon="◇" title="Ask your doctor" text="Send a secure message" onClick={() => onNavigate("messages")} /><Quick icon="▤" title="View prescriptions" text="3 active prescriptions" onClick={() => onNavigate("records")} /><Quick icon="⌁" title="Pay a bill" text="No outstanding balance" onClick={() => flash("You’re all paid up")}/></div></div>
  </>;
}

function DoctorOverview({ flash, onNavigate }: { flash:(s:string)=>void; onNavigate:(v:View)=>void }) {
  return <><div className="welcome-row"><div><p className="eyebrow">SATURDAY, 08 AUGUST</p><h1>Your clinical day.</h1><p>4 appointments · 2 items need your attention.</p></div><button className="primary" onClick={() => onNavigate("appointments")}>Manage availability</button></div><div className="stats-row"><Stat n="4" label="Appointments today" trend="1 virtual"/><Stat n="2" label="Pending requests" trend="Review now"/><Stat n="6" label="Unread messages" trend="2 urgent"/><Stat n="1" label="Unsigned note" trend="Complete"/></div><div className="doctor-grid"><section className="card schedule"><SectionHead eyebrow="TODAY" title="Schedule" action={<button className="text-link" onClick={() => onNavigate("appointments")}>Full calendar →</button>}/><Timeline time="9:00" name="Kabir Singh" reason="Diabetes follow-up" mode="In person"/><Timeline time="10:30" name="Ananya Iyer" reason="Annual wellness review" mode="Virtual" active/><Timeline time="1:00" name="Maya Patel" reason="Medication review" mode="In person"/><Timeline time="3:30" name="Rohan Das" reason="Lab results" mode="Virtual"/></section><section className="card attention"><SectionHead eyebrow="NEEDS ATTENTION" title="Clinical inbox"/><button onClick={() => flash("Lab report marked as reviewed")}><span className="record-icon coral">▦</span><div><b>CBC result · Ananya Iyer</b><small>Abnormal flag · received 8:42 AM</small></div><em>Review</em></button><button onClick={() => onNavigate("messages")}><span className="record-icon mint">○</span><div><b>Message · Kabir Singh</b><small>“Should I take my medication…”</small></div><em>Reply</em></button><button onClick={() => flash("Prescription renewal approved")}><span className="record-icon sand">▤</span><div><b>Renewal · Maya Patel</b><small>Metformin 500 mg</small></div><em>Approve</em></button></section></div></>;
}

function AdminOverview({ flash, onNavigate, logoUrl, setLogoUrl }: { flash:(s:string)=>void; onNavigate:(v:View)=>void; logoUrl:string; setLogoUrl:(s:string)=>void }) {
  return <><div className="welcome-row"><div><p className="eyebrow">LOTUS HOSPITAL · OPERATIONS</p><h1>Good morning, Ritika.</h1><p>Your hospital network is operating smoothly.</p></div><button className="primary" onClick={() => { onNavigate("people"); flash("User onboarding form opened"); }}>＋ Onboard user</button></div><div className="stats-row"><Stat n="1,284" label="Active patients" trend="↑ 6.2%"/><Stat n="48" label="Active clinicians" trend="3 pending"/><Stat n="92%" label="Appointments filled" trend="↑ 4.1%"/><Stat n="99.9%" label="Platform uptime" trend="Healthy"/></div><div className="doctor-grid"><section className="card admin-activity"><SectionHead eyebrow="TODAY" title="Operational activity"/><div className="activity-chart"><div style={{height:"45%"}}/><div style={{height:"62%"}}/><div style={{height:"51%"}}/><div style={{height:"78%"}}/><div style={{height:"69%"}}/><div style={{height:"88%"}}/><div style={{height:"73%"}}/></div><div className="chart-labels"><span>8am</span><span>10am</span><span>12pm</span><span>2pm</span><span>4pm</span></div></section><section className="card attention"><SectionHead eyebrow="ADMIN QUEUE" title="Access requests"/><button onClick={() => flash("Dr. Arjun Verma approved")}><span className="avatar mint">AV</span><div><b>Dr. Arjun Verma</b><small>Clinician access · Cardiology</small></div><em>Approve</em></button><button onClick={() => flash("Admin access review opened")}><span className="avatar coral">SK</span><div><b>Sneha Kapoor</b><small>Regional admin · Bengaluru</small></div><em>Review</em></button></section></div><BrandingControl logoUrl={logoUrl} setLogoUrl={setLogoUrl} flash={flash}/></>;
}

function Appointments({ role, onBook, booked, flash }: { role:Role; onBook:()=>void; booked:boolean; flash:(s:string)=>void }) {
  return <div className="page-view"><SectionHead eyebrow="CARE CALENDAR" title={role === "doctor" ? "Your appointments" : "Appointments"} action={<button className="primary" onClick={onBook}>＋ {role === "doctor" ? "Block availability" : "Book appointment"}</button>}/><div className="filter-row"><button className="selected">Upcoming</button><button>Past</button><button>Cancelled</button></div><section className="appointment-list card"><AppointmentRow date="08" month="AUG" title="Annual wellness review" doctor={role === "doctor" ? "Ananya Iyer" : "Dr. Nisha Rao"} mode="Virtual" time="10:30 AM" flash={flash}/>{booked && <AppointmentRow date="12" month="AUG" title="Follow-up consultation" doctor="Dr. Nisha Rao" mode="Virtual" time="4:30 PM" flash={flash}/>}<AppointmentRow date="18" month="AUG" title="Cardiology consultation" doctor={role === "doctor" ? "Rohan Das" : "Dr. Ayaan Mehta"} mode="In person" time="9:15 AM" flash={flash}/></section><section className="early-slot"><div><span>⚡</span><div><b>Want an earlier appointment?</b><p>Turn on alerts and we’ll notify you when a suitable slot opens.</p></div></div><button onClick={() => flash("Early appointment alerts are on")}>Notify me</button></section></div>;
}

function Records({ role, flash }: { role:Role; flash:(s:string)=>void }) {
  const [tab,setTab]=useState("All records");
  const [patient,setPatient]=useState("Ananya Iyer");
  if(role === "admin") return <AccessDenied />;
  const patients = [{name:"Ananya Iyer",id:"PT-20481",detail:"31 yrs · O+",initials:"AI"},{name:"Kabir Singh",id:"PT-20847",detail:"54 yrs · A+",initials:"KS"},{name:"Maya Patel",id:"PT-20116",detail:"42 yrs · B+",initials:"MP"},{name:"Rohan Das",id:"PT-20903",detail:"67 yrs · AB+",initials:"RD"}];
  const activePatient=patients.find(p=>p.name===patient)!;
  return <div className="page-view"><SectionHead eyebrow={role === "doctor" ? "ASSIGNED PATIENTS · AUTHORIZED ACCESS" : "MY HEALTH HISTORY · PRIVATE"} title={role === "doctor" ? "Patient records" : "My medical records"} action={role === "doctor" ? <button className="primary" onClick={() => flash(`Adding record for ${patient}`)}>＋ Add clinical record</button> : <button className="secondary" onClick={() => flash("Secure upload ready")}>↑ Upload my record</button>}/>{role === "doctor" ? <div className="patient-record-layout"><aside className="patient-roster card"><label>MY PATIENTS</label><div className="search">⌕ Search assigned patients</div>{patients.map(p=><button key={p.id} className={patient===p.name?"patient-option active":"patient-option"} onClick={()=>setPatient(p.name)}><span className="avatar mint">{p.initials}</span><div><b>{p.name}</b><small>{p.id} · {p.detail}</small></div><span>›</span></button>)}</aside><section className="record-scope"><div className="scope-banner"><div className="avatar coral">{activePatient.initials}</div><div><span>CURRENT PATIENT</span><h3>{activePatient.name}</h3><p>{activePatient.id} · {activePatient.detail} · Assigned to your care</p></div><em>Authorized</em></div><RecordCollection tab={tab} setTab={setTab} flash={flash}/></section></div> : <><div className="scope-banner patient-scope"><div className="avatar coral">AI</div><div><span>RECORD OWNER</span><h3>Ananya Iyer</h3><p>Patient ID · AH-20481 · Only your records are shown</p></div><em>Private</em></div><RecordCollection tab={tab} setTab={setTab} flash={flash}/></>}<p className="security-note">⌾ Access is logged. Records are encrypted and available only to the patient and authorized clinical team.</p></div>;
}

function RecordCollection({tab,setTab,flash}:{tab:string;setTab:(s:string)=>void;flash:(s:string)=>void}){return <><div className="record-tabs">{["All records","Summaries","Prescriptions","Lab reports","Imaging"].map(t=><button key={t} className={tab===t?"selected":""} onClick={()=>setTab(t)}>{t}</button>)}</div><div className="records-table card"><div className="table-head"><span>RECORD</span><span>DATE</span><span>SHARED BY</span><span>STATUS</span><span></span></div><TableRecord icon="▦" color="coral" title="Complete blood count" type="Lab report · PDF" date="04 Aug 2026" by="Aster Diagnostics" status="Reviewed" flash={flash}/><TableRecord icon="▤" color="mint" title="Consultation summary" type="Clinical note · PDF" date="28 Jul 2026" by="Dr. Nisha Rao" status="New" flash={flash}/><TableRecord icon="⌁" color="sand" title="Chest X-ray" type="Imaging · DICOM" date="14 Jul 2026" by="City Imaging" status="Reviewed" flash={flash}/><TableRecord icon="Rx" color="navy" title="Active prescription" type="Prescription · PDF" date="28 Jun 2026" by="Dr. Nisha Rao" status="Active" flash={flash}/></div></>}

function AccessDenied(){return <div className="access-denied card"><span className="lock-mark">⊘</span><p className="eyebrow">RESTRICTED BY ROLE POLICY</p><h1>Medical records are not available to administrators.</h1><p>Administrative roles can manage users, permissions, operations, and system settings—but cannot view clinical notes, prescriptions, lab reports, or imaging.</p><div><b>Need to support a patient?</b><span>Contact an authorized clinician or the privacy officer. Every attempted access is logged.</span></div></div>}

function Messages({ role, flash }: { role:Role; flash:(s:string)=>void }) {
  const [text,setText]=useState("");
  return <div className="page-view"><SectionHead eyebrow="SECURE INBOX" title="Messages" action={<button className="primary" onClick={() => flash("New conversation opened")}>＋ New message</button>}/><div className="message-layout card"><aside><div className="search">⌕ Search conversations</div><button className="conversation active"><span className="avatar mint">NR</span><div><b>{role === "doctor" ? "Ananya Iyer" : "Dr. Nisha Rao"}</b><p>Your results look good overall…</p><small>9:42 AM</small></div></button><button className="conversation"><span className="avatar coral">AM</span><div><b>{role === "doctor" ? "Kabir Singh" : "Dr. Ayaan Mehta"}</b><p>Let’s discuss at your visit.</p><small>Yesterday</small></div></button><button className="conversation"><span className="avatar sand">CH</span><div><b>Care team</b><p>Your appointment is confirmed.</p><small>Mon</small></div></button></aside><section className="chat"><header><div className="avatar mint">NR</div><div><b>{role === "doctor" ? "Ananya Iyer" : "Dr. Nisha Rao"}</b><span>Typically replies within 2 hours</span></div><button>•••</button></header><div className="chat-body"><div className="day-label">TODAY</div><div className="bubble received">Hi {role === "doctor" ? "Dr. Nisha" : "Ananya"}, your blood test results look good overall. Your iron is slightly low, so I’ve added a note with dietary guidance.<small>9:40 AM</small></div><div className="bubble sent">Thank you. Should I start an iron supplement now, or wait until our appointment?<small>9:41 AM · Read</small></div><div className="bubble received">Please wait until our appointment. We’ll review your history first and decide together.<small>9:42 AM</small></div></div><form onSubmit={e=>{e.preventDefault(); if(text.trim()){flash("Secure message sent"); setText("");}}}><button type="button">＋</button><input aria-label="Message" value={text} onChange={e=>setText(e.target.value)} placeholder="Write a secure message…"/><button className="send" aria-label="Send">↑</button></form></section></div></div>;
}

function CareNetwork({ role, flash }: { role:Role; flash:(s:string)=>void }) { return <div className="page-view"><SectionHead eyebrow={role === "admin" ? "ACCESS MANAGEMENT" : "YOUR TEAM"} title={role === "admin" ? "People & permissions" : "Care network"} action={<button className="primary" onClick={()=>flash(role === "admin" ? "Onboarding invite created" : "Care team search opened")}>＋ {role === "admin" ? "Onboard user" : "Add provider"}</button>}/><div className="people-grid">{doctors.map(d=><article className="person-card card" key={d.name}><div className={`avatar large ${d.color}`}>{d.initials}</div><span className="online"/><h3>{d.name}</h3><p>{d.specialty}</p><small>Next available</small><b>{d.next}</b><button onClick={()=>flash(`${d.name} profile opened`)}>View profile →</button></article>)}</div></div> }

function BookingModal({ onClose, onConfirm }: { onClose:()=>void; onConfirm:()=>void }) { const [step,setStep]=useState(1); const [mode,setMode]=useState("Virtual"); return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><div className="modal" role="dialog" aria-modal="true" aria-label="Book appointment"><header><div><span>STEP {step} OF 2</span><h2>{step===1?"Book an appointment":"Confirm your visit"}</h2></div><button onClick={onClose}>×</button></header>{step===1?<><label className="field-label">VISIT TYPE</label><div className="mode-picker"><button className={mode==="Virtual"?"selected":""} onClick={()=>setMode("Virtual")}><span>▣</span><b>Virtual visit</b><small>Video consultation</small></button><button className={mode==="In person"?"selected":""} onClick={()=>setMode("In person")}><span>⌖</span><b>In person</b><small>Lotus Hospital</small></button></div><label className="field-label">SELECT DOCTOR</label><div className="select-like"><span className="avatar mint">NR</span><div><b>Dr. Nisha Rao</b><small>Internal Medicine</small></div><span>⌄</span></div><label className="field-label">AVAILABLE TIMES · WED, 12 AUG</label><div className="times"><button>9:00 AM</button><button>10:30 AM</button><button className="selected">4:30 PM</button><button>5:15 PM</button></div><button className="primary full" onClick={()=>setStep(2)}>Continue</button></>:<><div className="confirm-card"><div className="date-block"><strong>12</strong><span>AUG</span></div><div><h3>Follow-up consultation</h3><p>4:30 – 5:00 PM · {mode}</p><div className="doctor-inline"><span className="avatar mint">NR</span>Dr. Nisha Rao</div></div></div><div className="payment-row"><div><span className="upi">UPI</span><div><b>Consultation fee</b><small>Secure UPI payment after confirmation</small></div></div><strong>₹800</strong></div><label className="check"><input type="checkbox" defaultChecked/> Send me an alert if an earlier slot opens</label><button className="primary full" onClick={onConfirm}>Confirm appointment · ₹800</button><button className="back" onClick={()=>setStep(1)}>← Change details</button></>}</div></div> }

function Brand({logoUrl,mobile=false}:{logoUrl:string;mobile?:boolean}){return <div className={mobile?"mobile-brand":"brand"}>{logoUrl?<img className="custom-logo" src={logoUrl} alt="Lotus Hospital logo"/>:<span className="brand-mark" aria-hidden="true">✿</span>}<span className="brand-name">Lotus <b>Hospital</b></span></div>}

function BrandingControl({logoUrl,setLogoUrl,flash}:{logoUrl:string;setLogoUrl:(s:string)=>void;flash:(s:string)=>void}){return <section className="card branding-card"><SectionHead eyebrow="BRAND SETTINGS" title="Hospital identity"/><div className="branding-body"><div className="logo-preview"><Brand logoUrl={logoUrl}/></div><div className="branding-copy"><b>Primary logo</b><p>Upload a PNG, JPG, or WebP logo. It updates across desktop and mobile navigation.</p><div><label className="secondary upload-button">Upload logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file){if(logoUrl)URL.revokeObjectURL(logoUrl);setLogoUrl(URL.createObjectURL(file));flash("Hospital logo updated for this preview");}}}/></label>{logoUrl&&<button className="text-link" onClick={()=>{URL.revokeObjectURL(logoUrl);setLogoUrl("");flash("Default Lotus Hospital logo restored");}}>Restore default</button>}</div></div><div className="brand-swatch"><span/><div><b>Lotus coral</b><small>#E97972</small></div></div></div></section>}

function Record({color,icon,title,meta,status}:{color:string;icon:string;title:string;meta:string;status:string}){return <div className="record-row"><span className={`record-icon ${color}`}>{icon}</span><div><b>{title}</b><small>{meta}</small></div><em>{status}</em><button>↓</button></div>}
function Quick({icon,title,text,onClick}:{icon:string;title:string;text:string;onClick:()=>void}){return <button className="quick-card" onClick={onClick}><span>{icon}</span><div><b>{title}</b><small>{text}</small></div><i>→</i></button>}
function Stat({n,label,trend}:{n:string;label:string;trend:string}){return <div className="stat card"><span>{label}</span><strong>{n}</strong><em>{trend}</em></div>}
function Timeline({time,name,reason,mode,active}:{time:string;name:string;reason:string;mode:string;active?:boolean}){return <div className={active?"timeline active":"timeline"}><span>{time}</span><i/><div><b>{name}</b><small>{reason}</small></div><em>{mode}</em><button>→</button></div>}
function AppointmentRow({date,month,title,doctor,mode,time,flash}:{date:string;month:string;title:string;doctor:string;mode:string;time:string;flash:(s:string)=>void}){return <div className="appointment-row"><div className="date-block"><strong>{date}</strong><span>{month}</span></div><div><h3>{title}</h3><p>{doctor}</p></div><span className="mode">{mode}</span><div className="appointment-time"><b>{time}</b><small>30 minutes</small></div><button className="secondary" onClick={()=>flash("Appointment details opened")}>View details</button><button className="more">•••</button></div>}
function TableRecord({icon,color,title,type,date,by,status,flash}:{icon:string;color:string;title:string;type:string;date:string;by:string;status:string;flash:(s:string)=>void}){return <div className="table-record"><div><span className={`record-icon ${color}`}>{icon}</span><div><b>{title}</b><small>{type}</small></div></div><span>{date}</span><span>{by}</span><em>{status}</em><button onClick={()=>flash(`${title} downloaded`)}>↓</button></div>}
