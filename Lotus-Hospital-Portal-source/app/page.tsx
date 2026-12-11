"use client";

import { useEffect, useState } from "react";
import { PortalAssistant } from "../components/portal-assistant";
import { checkSupabaseConnection, supabase } from "../lib/superbase";
import {
  getCurrentSupabaseProfile,
  signInWithSupabase,
  signOutFromSupabase,
  type SupabaseProfile,
} from "../lib/supabase-auth";

type Role = SupabaseProfile["role"];
type View = "overview" | "appointments" | "records" | "messages" | "people";
type BookingConfirmation = {
  id: string;
  startAt: string;
  visitMode: "virtual" | "in_person";
  clinicianName: string;
  specialty: string;
};

const BOOKING_TIME_ZONE = "Asia/Kolkata";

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
  const [profileId, setProfileId] = useState("");
  const [profileName, setProfileName] = useState("");
  const [view, setView] = useState<View>("overview");
  const [bookingOpen, setBookingOpen] = useState(false);
  const [booking, setBooking] = useState<BookingConfirmation | null>(null);
  const [toast, setToast] = useState("");
  const [logoUrl, setLogoUrl] = useState("");

  useEffect(() => {
    let active = true;

    getCurrentSupabaseProfile()
      .then((profile) => {
        if (!active || !profile) return;
        setRole(profile.role);
        setProfileId(profile.id);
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
        setProfileId("");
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
  const openBooking = () => {
    if (role !== "patient") {
      flash(role === "doctor" ? "Clinician availability management is not connected yet." : "Only patient accounts can request appointments.");
      return;
    }
    setBookingOpen(true);
  };

  if (authLoading) return <main className="login-page">Restoring your secure session…</main>;

  if (!authenticated) return <>
    <LoginScreen onLogin={(profile) => { setRole(profile.role); setProfileId(profile.id); setProfileName(profile.full_name || profile.email); setView("overview"); setAuthenticated(true); }} />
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
          <button onClick={() => { setView("appointments"); openBooking(); }}>{role === "patient" ? "Book virtual visit" : "View schedule"} <span>↗</span></button>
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
          {view === "overview" && role === "patient" && <PatientOverview name={person} onBook={openBooking} onNavigate={setView} flash={flash} booking={booking} />}
          {view === "overview" && role === "doctor" && <DoctorOverview flash={flash} onNavigate={setView} />}
          {view === "overview" && role === "admin" && <AdminOverview flash={flash} onNavigate={setView} logoUrl={logoUrl} setLogoUrl={setLogoUrl} />}
          {view === "appointments" && <Appointments role={role} onBook={openBooking} booking={booking} flash={flash} />}
          {view === "records" && <Records role={role} flash={flash} />}
          {view === "messages" && <Messages role={role} flash={flash} />}
          {view === "people" && <CareNetwork role={role} flash={flash} />}
        </div>
      </section>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {visibleNav.slice(0,4).map(item => <button key={item.id} onClick={() => setView(item.id)} className={view === item.id ? "active" : ""}><span>{item.icon}</span>{item.label.split(" ")[0]}</button>)}
      </nav>

      {bookingOpen && role === "patient" && <BookingModal onClose={() => setBookingOpen(false)} onConfirm={(confirmation) => { setBooking(confirmation); setBookingOpen(false); flash("Appointment request saved to your account."); }} />}
      {toast && <div className="toast"><span>✓</span>{toast}</div>}
      <PortalAssistant role={role} userId={profileId} onBook={openBooking} onNavigate={setView} />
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

function PatientOverview({ name, onBook, onNavigate, flash, booking }: { name: string; onBook: () => void; onNavigate: (v: View) => void; flash: (s:string)=>void; booking: BookingConfirmation | null }) {
  const appointmentDate = booking ? new Date(booking.startAt) : null;
  const appointmentDay = appointmentDate ? new Intl.DateTimeFormat(undefined, { timeZone: BOOKING_TIME_ZONE, day: "2-digit" }).format(appointmentDate) : "08";
  const appointmentMonth = appointmentDate ? new Intl.DateTimeFormat(undefined, { timeZone: BOOKING_TIME_ZONE, month: "short" }).format(appointmentDate).toUpperCase() : "AUG";
  const appointmentTime = appointmentDate ? new Intl.DateTimeFormat(undefined, { timeZone: BOOKING_TIME_ZONE, hour: "numeric", minute: "2-digit" }).format(appointmentDate) : "10:30 AM";
  const visitMode = booking?.visitMode === "in_person" ? "In-person visit" : "Virtual visit";
  return <>
    <div className="welcome-row"><div><p className="eyebrow">SATURDAY, 08 AUGUST</p><h1>Good morning, {name}.</h1><p>Here’s what’s happening with your care today.</p></div><button className="primary" onClick={onBook}><span>＋</span> Book appointment</button></div>
    <div className="dashboard-grid">
      <section className="next-card dark-card">
        <div className="card-top"><span className="pill light">NEXT APPOINTMENT</span><button aria-label="More appointment options">•••</button></div>
        <div className="appointment-date"><div><strong>{booking ? appointmentDay : "08"}</strong><span>{booking ? appointmentMonth : "AUG"}</span></div><i></i><div><h3>{booking ? "Appointment request" : "Annual wellness review"}</h3><p>{booking ? appointmentTime : "10:30 AM"} · {booking ? visitMode : "Virtual visit"}</p></div></div>
        <div className="doctor-line"><div className="avatar mint">{booking?.clinicianName.split(" ").map(part => part[0]).slice(0, 2).join("") ?? "NR"}</div><div><strong>{booking?.clinicianName ?? "Dr. Nisha Rao"}</strong><span>{booking?.specialty ?? "Internal Medicine"}</span></div><button disabled={Boolean(booking)} onClick={() => flash("Your appointment request is awaiting confirmation")}>{booking ? "Awaiting confirmation" : "Join waiting room"}</button></div>
      </section>
      <section className="vitals-card card"><div className="card-top"><div><span className="pill coral">LATEST VITALS</span><p>Updated 2 days ago</p></div><button onClick={() => flash("Vitals entry opened")}>＋ Add</button></div><div className="vitals"><div><span>HEART RATE</span><strong>72 <small>bpm</small></strong><em>↘ 3%</em></div><div><span>BLOOD PRESSURE</span><strong>118/76</strong><em className="steady">Stable</em></div><div><span>WEIGHT</span><strong>61.4 <small>kg</small></strong><em>↘ 0.6</em></div></div><div className="sparkline"><i/><i/><i/><i/><i/><i/><i/></div></section>
      <section className="records-card card"><SectionHead title="Recent records" action={<button className="text-link" onClick={() => onNavigate("records")}>View all →</button>} /><div className="record-list"><Record color="coral" icon="▦" title="Complete blood count" meta="Lab report · 04 Aug 2026" status="Reviewed"/><Record color="mint" icon="▤" title="Consultation summary" meta="Dr. Nisha Rao · 28 Jul 2026" status="New"/><Record color="sand" icon="⌁" title="Chest X-ray" meta="Imaging · 14 Jul 2026" status="Reviewed"/></div></section>
      <section className="tasks-card card"><SectionHead title="For you" /><div className="task-progress"><strong>2 of 3</strong><span>done</span><div><i /></div></div><div className="task-check-row"><input id="task-upload-labs" type="checkbox" defaultChecked/><label htmlFor="task-upload-labs"><b>Upload prior lab results</b><small>Completed today</small></label></div><div className="task-check-row"><input id="task-check-in" type="checkbox"/><label htmlFor="task-check-in"><b>Complete pre-visit check-in</b><small>Due today · 5 min</small></label></div><div className="task-check-row"><input id="task-insurance" type="checkbox"/><label htmlFor="task-insurance"><b>Confirm insurance details</b><small>Due 10 Aug</small></label></div></section>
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

function Appointments({ role, onBook, booking, flash }: { role:Role; onBook:()=>void; booking:BookingConfirmation | null; flash:(s:string)=>void }) {
  const appointmentDate = booking ? new Date(booking.startAt) : null;
  const appointmentDay = appointmentDate ? new Intl.DateTimeFormat(undefined, { timeZone: BOOKING_TIME_ZONE, day: "2-digit" }).format(appointmentDate) : "";
  const appointmentMonth = appointmentDate ? new Intl.DateTimeFormat(undefined, { timeZone: BOOKING_TIME_ZONE, month: "short" }).format(appointmentDate).toUpperCase() : "";
  const appointmentTime = appointmentDate ? new Intl.DateTimeFormat(undefined, { timeZone: BOOKING_TIME_ZONE, hour: "numeric", minute: "2-digit" }).format(appointmentDate) : "";
  return <div className="page-view"><SectionHead eyebrow="CARE CALENDAR" title={role === "doctor" ? "Your appointments" : "Appointments"} action={role === "patient" ? <button className="primary" onClick={onBook}>＋ Book appointment</button> : role === "doctor" ? <button className="secondary" onClick={onBook}>Manage availability</button> : undefined}/><div className="filter-row"><button className="selected">Upcoming</button><button>Past</button><button>Cancelled</button></div><section className="appointment-list card">{booking && role === "patient" && <AppointmentRow date={appointmentDay} month={appointmentMonth} title="Appointment request" doctor={booking.clinicianName} mode={booking.visitMode === "virtual" ? "Virtual" : "In person"} time={appointmentTime} flash={flash}/>}<AppointmentRow date="08" month="AUG" title="Annual wellness review" doctor={role === "doctor" ? "Ananya Iyer" : "Dr. Nisha Rao"} mode="Virtual" time="10:30 AM" flash={flash}/><AppointmentRow date="18" month="AUG" title="Cardiology consultation" doctor={role === "doctor" ? "Rohan Das" : "Dr. Ayaan Mehta"} mode="In person" time="9:15 AM" flash={flash}/></section>{role === "patient" && <section className="early-slot"><div><span>⚡</span><div><b>Want an earlier appointment?</b><p>Turn on alerts and we’ll notify you when a suitable slot opens.</p></div></div><button onClick={() => flash("Earlier-slot alerts are not connected yet")}>Notify me</button></section>}</div>;
}

function Records({ role, flash }: { role: Role; flash: (message: string) => void }) {
  const [tab, setTab] = useState("All records");
  const [patient, setPatient] = useState("Ananya Iyer");
  const [patientQuery, setPatientQuery] = useState("");
  if (role === "admin") return <AccessDenied />;

  const patients = [
    { name: "Ananya Iyer", id: "PT-20481", detail: "31 yrs · O+", initials: "AI" },
    { name: "Kabir Singh", id: "PT-20847", detail: "54 yrs · A+", initials: "KS" },
    { name: "Maya Patel", id: "PT-20116", detail: "42 yrs · B+", initials: "MP" },
    { name: "Rohan Das", id: "PT-20903", detail: "67 yrs · AB+", initials: "RD" },
  ];
  const visiblePatients = patients.filter((item) => item.name.toLowerCase().includes(patientQuery.toLowerCase()));
  const activePatient = patients.find((item) => item.name === patient)!;

  return <div className="page-view">
    <SectionHead
      eyebrow={role === "doctor" ? "ASSIGNED PATIENTS · AUTHORIZED ACCESS" : "MY HEALTH HISTORY · PRIVATE"}
      title={role === "doctor" ? "Patient records" : "My medical records"}
      action={role === "doctor"
        ? <button className="primary" onClick={() => flash(`Adding record for ${patient}`)}>＋ Add clinical record</button>
        : <button className="secondary" onClick={() => flash("Secure upload ready")}>↑ Upload my record</button>}
    />
    {role === "doctor" ? <div className="patient-record-layout">
      <aside className="patient-roster card">
        <label htmlFor="assigned-patient-search">MY PATIENTS</label>
        <input
          id="assigned-patient-search"
          className="search"
          value={patientQuery}
          onChange={(event) => setPatientQuery(event.target.value)}
          placeholder="Search assigned patients"
        />
        {visiblePatients.map((item) => <button key={item.id} className={patient === item.name ? "patient-option active" : "patient-option"} onClick={() => setPatient(item.name)}>
          <span className="avatar mint">{item.initials}</span>
          <div><b>{item.name}</b><small>{item.id} · {item.detail}</small></div>
          <span>›</span>
        </button>)}
      </aside>
      <section className="record-scope">
        <div className="scope-banner"><div className="avatar coral">{activePatient.initials}</div><div><span>CURRENT PATIENT</span><h3>{activePatient.name}</h3><p>{activePatient.id} · {activePatient.detail} · Assigned to your care</p></div><em>Authorized</em></div>
        <RecordCollection tab={tab} setTab={setTab} flash={flash} />
      </section>
    </div> : <>
      <div className="scope-banner patient-scope"><div className="avatar coral">AI</div><div><span>RECORD OWNER</span><h3>Ananya Iyer</h3><p>Patient ID · AH-20481 · Only your records are shown</p></div><em>Private</em></div>
      <RecordCollection tab={tab} setTab={setTab} flash={flash} />
    </>}
    <p className="security-note">⌾ Access is logged. Records are encrypted and available only to the patient and authorized clinical team.</p>
  </div>;
}

function RecordCollection({tab,setTab,flash}:{tab:string;setTab:(s:string)=>void;flash:(s:string)=>void}){return <><div className="record-tabs">{["All records","Summaries","Prescriptions","Lab reports","Imaging"].map(t=><button key={t} className={tab===t?"selected":""} onClick={()=>setTab(t)}>{t}</button>)}</div><div className="records-table card"><div className="table-head"><span>RECORD</span><span>DATE</span><span>SHARED BY</span><span>STATUS</span><span></span></div><TableRecord icon="▦" color="coral" title="Complete blood count" type="Lab report · PDF" date="04 Aug 2026" by="Aster Diagnostics" status="Reviewed" flash={flash}/><TableRecord icon="▤" color="mint" title="Consultation summary" type="Clinical note · PDF" date="28 Jul 2026" by="Dr. Nisha Rao" status="New" flash={flash}/><TableRecord icon="⌁" color="sand" title="Chest X-ray" type="Imaging · DICOM" date="14 Jul 2026" by="City Imaging" status="Reviewed" flash={flash}/><TableRecord icon="Rx" color="navy" title="Active prescription" type="Prescription · PDF" date="28 Jun 2026" by="Dr. Nisha Rao" status="Active" flash={flash}/></div></>}

function AccessDenied(){return <div className="access-denied card"><span className="lock-mark">⊘</span><p className="eyebrow">RESTRICTED BY ROLE POLICY</p><h1>Medical records are not available to administrators.</h1><p>Administrative roles can manage users, permissions, operations, and system settings—but cannot view clinical notes, prescriptions, lab reports, or imaging.</p><div><b>Need to support a patient?</b><span>Contact an authorized clinician or the privacy officer. Every attempted access is logged.</span></div></div>}

function Messages({ role, flash }: { role:Role; flash:(s:string)=>void }) {
  const [text,setText]=useState("");
  return <div className="page-view"><SectionHead eyebrow="SECURE INBOX" title="Messages" action={<button className="primary" onClick={() => flash("New conversation opened")}>＋ New message</button>}/><div className="message-layout card"><aside><div className="search">⌕ Search conversations</div><button className="conversation active"><span className="avatar mint">NR</span><div><b>{role === "doctor" ? "Ananya Iyer" : "Dr. Nisha Rao"}</b><p>Your results look good overall…</p><small>9:42 AM</small></div></button><button className="conversation"><span className="avatar coral">AM</span><div><b>{role === "doctor" ? "Kabir Singh" : "Dr. Ayaan Mehta"}</b><p>Let’s discuss at your visit.</p><small>Yesterday</small></div></button><button className="conversation"><span className="avatar sand">CH</span><div><b>Care team</b><p>Your appointment is confirmed.</p><small>Mon</small></div></button></aside><section className="chat"><header><div className="avatar mint">NR</div><div><b>{role === "doctor" ? "Ananya Iyer" : "Dr. Nisha Rao"}</b><span>Typically replies within 2 hours</span></div><button>•••</button></header><div className="chat-body"><div className="day-label">TODAY</div><div className="bubble received">Hi {role === "doctor" ? "Dr. Nisha" : "Ananya"}, your blood test results look good overall. Your iron is slightly low, so I’ve added a note with dietary guidance.<small>9:40 AM</small></div><div className="bubble sent">Thank you. Should I start an iron supplement now, or wait until our appointment?<small>9:41 AM · Read</small></div><div className="bubble received">Please wait until our appointment. We’ll review your history first and decide together.<small>9:42 AM</small></div></div><form onSubmit={e=>{e.preventDefault(); if(text.trim()){flash("Secure message sent"); setText("");}}}><button type="button">＋</button><input aria-label="Message" value={text} onChange={e=>setText(e.target.value)} placeholder="Write a secure message…"/><button className="send" aria-label="Send">↑</button></form></section></div></div>;
}

function CareNetwork({ role, flash }: { role:Role; flash:(s:string)=>void }) { return <div className="page-view"><SectionHead eyebrow={role === "admin" ? "ACCESS MANAGEMENT" : "YOUR TEAM"} title={role === "admin" ? "People & permissions" : "Care network"} action={<button className="primary" onClick={()=>flash(role === "admin" ? "Onboarding invite created" : "Care team search opened")}>＋ {role === "admin" ? "Onboard user" : "Add provider"}</button>}/><div className="people-grid">{doctors.map(d=><article className="person-card card" key={d.name}><div className={`avatar large ${d.color}`}>{d.initials}</div><span className="online"/><h3>{d.name}</h3><p>{d.specialty}</p><small>Next available</small><b>{d.next}</b><button onClick={()=>flash(`${d.name} profile opened`)}>View profile →</button></article>)}</div></div> }

function BookingModal({ onClose, onConfirm }: { onClose: () => void; onConfirm: (booking: BookingConfirmation) => void }) {
  const [step, setStep] = useState(1);
  const [mode, setMode] = useState<"virtual" | "in_person">("virtual");
  const [clinicians, setClinicians] = useState<{ id: string; full_name: string; specialty: string }[]>([]);
  const [availability, setAvailability] = useState<{ day_of_week: number; starts_at: string; ends_at: string; time_zone: string }[]>([]);
  const [clinicianId, setClinicianId] = useState("");
  const [startAt, setStartAt] = useState(() => toDateTimeLocalInZone(new Date(Date.now() + 24 * 60 * 60 * 1000), BOOKING_TIME_ZONE));
  const [minimumDateTime] = useState(() => toDateTimeLocalInZone(new Date(Date.now() + 15 * 60 * 1000), BOOKING_TIME_ZONE));
  const [reason, setReason] = useState("");
  const [loadingClinicians, setLoadingClinicians] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data, error: queryError } = await supabase
          .from("clinician_directory")
          .select("id, full_name, specialty")
          .order("full_name");
        if (!active) return;
        if (queryError) {
          setError("Could not load clinicians. Apply the clinician-directory migration, then try again.");
          return;
        }
        const availableClinicians = data ?? [];
        setClinicians(availableClinicians);
        setClinicianId(availableClinicians[0]?.id ?? "");
        if (!availableClinicians.length) setError("No active clinicians are available for booking yet.");
      } catch {
        if (active) setError("Could not connect to the clinician directory. Please try again.");
      } finally {
        if (active) setLoadingClinicians(false);
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (!clinicianId) {
      return () => { active = false; };
    }

    void (async () => {
      const { data, error: availabilityError } = await supabase
        .from("clinician_availability")
        .select("day_of_week, starts_at, ends_at, time_zone")
        .eq("clinician_id", clinicianId)
        .eq("is_active", true)
        .order("day_of_week");
      if (!active) return;
      setAvailability(availabilityError ? [] : data ?? []);
    })();

    return () => { active = false; };
  }, [clinicianId]);

  const selectedClinician = clinicians.find((clinician) => clinician.id === clinicianId);
  const selectedDate = dateTimeLocalInZoneToUtc(startAt, BOOKING_TIME_ZONE);

  function continueToConfirmation() {
    setError("");
    if (!selectedClinician) {
      setError("Select an active clinician before continuing.");
      return;
    }
    if (!Number.isFinite(selectedDate.getTime()) || selectedDate <= new Date()) {
      setError("Choose a future date and time.");
      return;
    }
    setStep(2);
  }

  async function submitBooking() {
    if (!selectedClinician) return;
    setSaving(true);
    setError("");
    const start = selectedDate;
    const end = new Date(start.getTime() + 30 * 60 * 1000);

    try {
      const { data, error: bookingError } = await supabase.rpc("book_appointment", {
        p_clinician_id: selectedClinician.id,
        p_start_at: start.toISOString(),
        p_end_at: end.toISOString(),
        p_visit_mode: mode,
        p_reason: reason.trim() || null,
      });
      if (bookingError) {
        const detail = bookingError.message.toLowerCase();
        if (detail.includes("clinician is unavailable")) {
          throw new Error("This clinician is no longer active for booking. Refresh the clinician list or contact the administrator.");
        }
        if (bookingError.code === "23P01" || detail.includes("overlap")) {
          throw new Error("Another appointment overlaps this slot. Choose a different time.");
        }
        if (detail.includes("not available at that time") || detail.includes("time is invalid") || detail.includes("availability")) {
          const utcTime = start.toISOString().replace("T", " ").slice(0, 16);
          throw new Error(`The database checked ${utcTime} UTC and found it outside this clinician's hours. Compare that UTC time with the hours shown above.`);
        }
        if (detail.includes("patient account required")) {
          throw new Error("Only patient accounts can request appointments.");
        }
        if (bookingError.code === "PGRST202") {
          throw new Error("The book_appointment database function is missing. Apply the healthcare portal migration in Supabase.");
        }
        if (bookingError.code === "42501") {
          throw new Error("Supabase denied access to the booking function. Check the authenticated role and function grants.");
        }
        throw new Error(`The appointment could not be saved${bookingError.code ? ` (${bookingError.code})` : ""}. Please contact the administrator.`);
      }
      if (typeof data !== "string") throw new Error("The database did not return an appointment ID.");
      onConfirm({
        id: data,
        startAt: start.toISOString(),
        visitMode: mode,
        clinicianName: selectedClinician.full_name,
        specialty: selectedClinician.specialty,
      });
    } catch (bookingError) {
      setError(bookingError instanceof Error ? bookingError.message : "Unable to save the appointment.");
    } finally {
      setSaving(false);
    }
  }

  return <div className="modal-backdrop">
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="booking-title">
      <header>
        <div><span>STEP {step} OF 2</span><h2 id="booking-title">{step === 1 ? "Book an appointment" : "Confirm your request"}</h2></div>
        <button type="button" aria-label="Close booking" onClick={onClose}>×</button>
      </header>

      {step === 1 ? <>
        <label className="field-label" htmlFor="booking-mode">VISIT TYPE</label>
        <select id="booking-mode" className="booking-input" value={mode} onChange={(event) => setMode(event.target.value as "virtual" | "in_person")}>
          <option value="virtual">Virtual visit</option>
          <option value="in_person">In person</option>
        </select>

        <label className="field-label" htmlFor="booking-clinician">SELECT CLINICIAN</label>
        <select id="booking-clinician" className="booking-input" value={clinicianId} onChange={(event) => { setClinicianId(event.target.value); setAvailability([]); }} disabled={loadingClinicians || clinicians.length === 0}>
          {loadingClinicians && <option value="">Loading clinicians…</option>}
          {!loadingClinicians && clinicians.length === 0 && <option value="">No clinicians available</option>}
          {clinicians.map((clinician) => <option key={clinician.id} value={clinician.id}>{clinician.full_name} · {clinician.specialty}</option>)}
        </select>

        <label className="field-label" htmlFor="booking-start">DATE AND TIME · IST</label>
        <input id="booking-start" className="booking-input" type="datetime-local" min={minimumDateTime} value={startAt} onChange={(event) => setStartAt(event.target.value)} required />
        <p className="booking-note">{availability.length
          ? `Available: ${availability.map((slot) => formatAvailabilityInIst(slot)).join(", ")}. Enter the appointment time in IST.`
          : "No active availability is listed for this clinician yet."}</p>

        <label className="field-label" htmlFor="booking-reason">REASON FOR VISIT <span>(OPTIONAL)</span></label>
        <input id="booking-reason" className="booking-input" type="text" maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Brief reason for the visit" />
        {error && <div className="login-error" role="alert"><span>!</span>{error}</div>}
        <p className="booking-note">Requests are checked against the clinician&apos;s availability and saved as pending until confirmed.</p>
        <button className="primary full" type="button" disabled={loadingClinicians || !clinicians.length} onClick={continueToConfirmation}>Review request</button>
      </> : <>
        <div className="confirm-card">
          <div className="date-block"><strong>{new Intl.DateTimeFormat(undefined, { timeZone: BOOKING_TIME_ZONE, day: "2-digit" }).format(selectedDate)}</strong><span>{new Intl.DateTimeFormat(undefined, { timeZone: BOOKING_TIME_ZONE, month: "short" }).format(selectedDate).toUpperCase()}</span></div>
          <div><h3>{selectedClinician?.full_name}</h3><p>{new Intl.DateTimeFormat(undefined, { timeZone: BOOKING_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(selectedDate)} IST · {mode === "virtual" ? "Virtual visit" : "In person"} · 30 minutes</p><div className="doctor-inline">{selectedClinician?.specialty}</div><small className="booking-timezone">Database time: {selectedDate.toISOString().replace("T", " ").slice(0, 16)} UTC</small></div>
        </div>
        {reason.trim() && <p className="booking-note">Reason: {reason.trim()}</p>}
        {error && <div className="login-error" role="alert"><span>!</span>{error}</div>}
        <button className="primary full" type="button" disabled={saving} onClick={() => void submitBooking()}>{saving ? "Saving request…" : "Request appointment"}</button>
        <button className="back" type="button" disabled={saving} onClick={() => setStep(1)}>← Change details</button>
      </>}
    </div>
  </div>;
}

function toDateTimeLocalInZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

function dateTimeLocalInZoneToUtc(value: string, timeZone: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return new Date(Number.NaN);

  const [, year, month, day, hour, minute] = match.map(Number);
  const targetWallTime = Date.UTC(year, month - 1, day, hour, minute);
  let utcTime = targetWallTime;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(utcTime)).map((part) => [part.type, part.value]));
    const representedWallTime = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    const correction = targetWallTime - representedWallTime;
    utcTime += correction;
    if (correction === 0) break;
  }

  return new Date(utcTime);
}

function formatAvailabilityInIst(slot: { day_of_week: number; starts_at: string; ends_at: string; time_zone: string }): string {
  const referenceMonday = new Date(Date.UTC(2026, 0, 5 + slot.day_of_week - 1));
  const scheduleDate = toDateTimeLocalInZone(referenceMonday, slot.time_zone).slice(0, 10);
  const start = dateTimeLocalInZoneToUtc(`${scheduleDate}T${slot.starts_at.slice(0, 5)}`, slot.time_zone);
  const end = dateTimeLocalInZoneToUtc(`${scheduleDate}T${slot.ends_at.slice(0, 5)}`, slot.time_zone);
  const formatter = new Intl.DateTimeFormat(undefined, {
    timeZone: BOOKING_TIME_ZONE,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return `${formatter.format(start)}–${formatter.format(end)} IST`;
}

function Brand({logoUrl,mobile=false}:{logoUrl:string;mobile?:boolean}){return <div className={mobile?"mobile-brand":"brand"}>{logoUrl?<img className="custom-logo" src={logoUrl} alt="Lotus Hospital logo"/>:<span className="brand-mark" aria-hidden="true">✿</span>}<span className="brand-name">Lotus <b>Hospital</b></span></div>}

function BrandingControl({logoUrl,setLogoUrl,flash}:{logoUrl:string;setLogoUrl:(s:string)=>void;flash:(s:string)=>void}){return <section className="card branding-card"><SectionHead eyebrow="BRAND SETTINGS" title="Hospital identity"/><div className="branding-body"><div className="logo-preview"><Brand logoUrl={logoUrl}/></div><div className="branding-copy"><b>Primary logo</b><p>Upload a PNG, JPG, or WebP logo. It updates across desktop and mobile navigation.</p><div><label className="secondary upload-button">Upload logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file){if(logoUrl)URL.revokeObjectURL(logoUrl);setLogoUrl(URL.createObjectURL(file));flash("Hospital logo updated for this preview");}}}/></label>{logoUrl&&<button className="text-link" onClick={()=>{URL.revokeObjectURL(logoUrl);setLogoUrl("");flash("Default Lotus Hospital logo restored");}}>Restore default</button>}</div></div><div className="brand-swatch"><span/><div><b>Lotus coral</b><small>#E97972</small></div></div></div></section>}

function Record({color,icon,title,meta,status}:{color:string;icon:string;title:string;meta:string;status:string}){return <div className="record-row"><span className={`record-icon ${color}`}>{icon}</span><div><b>{title}</b><small>{meta}</small></div><em>{status}</em><button>↓</button></div>}
function Quick({icon,title,text,onClick}:{icon:string;title:string;text:string;onClick:()=>void}){return <button className="quick-card" onClick={onClick}><span>{icon}</span><div><b>{title}</b><small>{text}</small></div><i>→</i></button>}
function Stat({n,label,trend}:{n:string;label:string;trend:string}){return <div className="stat card"><span>{label}</span><strong>{n}</strong><em>{trend}</em></div>}
function Timeline({time,name,reason,mode,active}:{time:string;name:string;reason:string;mode:string;active?:boolean}){return <div className={active?"timeline active":"timeline"}><span>{time}</span><i/><div><b>{name}</b><small>{reason}</small></div><em>{mode}</em><button>→</button></div>}
function AppointmentRow({date,month,title,doctor,mode,time,flash}:{date:string;month:string;title:string;doctor:string;mode:string;time:string;flash:(s:string)=>void}){return <div className="appointment-row"><div className="date-block"><strong>{date}</strong><span>{month}</span></div><div><h3>{title}</h3><p>{doctor}</p></div><span className="mode">{mode}</span><div className="appointment-time"><b>{time}</b><small>30 minutes</small></div><button className="secondary" onClick={()=>flash("Appointment details opened")}>View details</button><button className="more">•••</button></div>}
function TableRecord({icon,color,title,type,date,by,status,flash}:{icon:string;color:string;title:string;type:string;date:string;by:string;status:string;flash:(s:string)=>void}){return <div className="table-record"><div><span className={`record-icon ${color}`}>{icon}</span><div><b>{title}</b><small>{type}</small></div></div><span>{date}</span><span>{by}</span><em>{status}</em><button onClick={()=>flash(`${title} downloaded`)}>↓</button></div>}
