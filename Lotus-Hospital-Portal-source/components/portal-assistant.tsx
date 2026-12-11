"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "../lib/superbase";
import type { PortalRole } from "../lib/supabase-auth";

type View = "overview" | "appointments" | "records" | "messages" | "people";
type ChatMessage = { id: number; sender: "assistant" | "user"; text: string };

type Props = {
  role: PortalRole;
  userId: string;
  onBook: () => void;
  onNavigate: (view: View) => void;
};

const suggestions: Record<PortalRole, string[]> = {
  patient: ["Book an appointment", "My appointments", "My medical records"],
  doctor: ["My schedule", "Assigned patients", "Clinical messages"],
  admin: ["Access requests", "Hospital appointments", "Admin permissions"],
};

export function PortalAssistant({ role, userId, onBook, onNavigate }: Props) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 1, sender: "assistant", text: "Hi. I can help you find portal features and answer common account questions. What do you need?" },
  ]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, open]);

  async function answer(text: string) {
    const question = text.trim();
    if (!question || busy) return;

    setInput("");
    setBusy(true);
    setMessages((current) => [...current, { id: Date.now(), sender: "user", text: question }]);

    try {
      const reply = await getReply(question, role, userId, onBook, onNavigate);
      setMessages((current) => [...current, { id: Date.now() + 1, sender: "assistant", text: reply }]);
    } catch {
      setMessages((current) => [...current, {
        id: Date.now() + 1,
        sender: "assistant",
        text: "I couldn't retrieve that from the portal right now. Please try again or contact hospital support.",
      }]);
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void answer(input);
  }

  return <>
    {open && <section className="portal-assistant-panel" aria-label="Portal assistant">
      <header className="portal-assistant-header">
        <div><strong>Portal assistant</strong><span>{role === "doctor" ? "Clinician portal" : `${role[0].toUpperCase()}${role.slice(1)} portal`}</span></div>
        <button type="button" aria-label="Close assistant" onClick={() => setOpen(false)}>×</button>
      </header>
      <div className="portal-assistant-messages" aria-live="polite">
        {messages.map((message) => <p key={message.id} className={`assistant-message ${message.sender}`}>
          {message.text}
        </p>)}
        {busy && <p className="assistant-typing" role="status">Checking the portal…</p>}
        <div ref={endRef} />
      </div>
      <div className="portal-assistant-suggestions" aria-label="Suggested questions">
        {suggestions[role].map((suggestion) => <button key={suggestion} type="button" disabled={busy} onClick={() => void answer(suggestion)}>{suggestion}</button>)}
      </div>
      <form className="portal-assistant-form" onSubmit={submit}>
        <label className="sr-only" htmlFor="portal-assistant-input">Ask about the portal</label>
        <input id="portal-assistant-input" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about the portal" disabled={busy} />
        <button type="submit" aria-label="Send message" disabled={busy || !input.trim()}>Send</button>
      </form>
      <p className="portal-assistant-disclaimer">Portal help only. For medical advice, contact your care team.</p>
    </section>}
    <button className="portal-assistant-trigger" type="button" aria-expanded={open} aria-label={open ? "Close portal assistant" : "Open portal assistant"} onClick={() => setOpen((value) => !value)}>
      <span aria-hidden="true">{open ? "×" : "?"}</span><b>Help</b>
    </button>
  </>;
}

async function getReply(
  question: string,
  role: PortalRole,
  userId: string,
  onBook: () => void,
  onNavigate: (view: View) => void,
): Promise<string> {
  const text = question.toLowerCase();

  if (/symptom|diagnos|treatment|medicine|medication|pain|emergency/.test(text)) {
    return "I can help with portal navigation, but I can't assess symptoms or recommend treatment. Please message your care team or use your local emergency service for urgent concerns.";
  }

  if (role === "patient" && /book|schedule|new appointment/.test(text)) {
    onBook();
    return "I opened appointment booking. Choose a clinician, an available future time, and a visit type. The database checks availability before saving your request.";
  }

  if (/appointment|schedule|calendar|visit/.test(text)) {
    onNavigate("appointments");
    return await getAppointmentSummary(role, userId);
  }

  if (/record|prescription|lab|imaging|result|chart/.test(text)) {
    if (role === "admin") return "Clinical records are restricted to patients and their assigned care team. Admin accounts don't have access to charts or prescriptions.";
    onNavigate("records");
    return role === "patient"
      ? "I opened Medical records. Your chart is private to you and your authorized care team."
      : "I opened Patient records. The database limits chart access to patients assigned to your care.";
  }

  if (/message|inbox|conversation|contact doctor/.test(text)) {
    if (role === "admin") return "Admin accounts don't have access to clinical conversations. Use Access Management for account-related requests.";
    onNavigate("messages");
    return "I opened the secure messages area. Conversations are limited to their patient and assigned clinician.";
  }

  if (/access request|onboard|user|permission|admin/.test(text)) {
    if (role !== "admin") return "For account access or role changes, contact the hospital administrator. Portal roles are assigned by an administrator, not chosen during sign-up.";
    onNavigate("people");
    return "I opened People & permissions. Admins can review access requests and manage operational accounts, but cannot open clinical records.";
  }

  if (/password|sign.?in|login|account/.test(text)) {
    return "Sign in with the email and password registered in Supabase Auth. If you can't sign in, use the account recovery flow or contact hospital support. Your password is never stored in the profiles table.";
  }

  if (/patient|assigned/.test(text) && role === "doctor") {
    onNavigate("records");
    return "I opened Patient records. Only patients assigned to your care are available under the database access rules.";
  }

  if (/appointment|operation|hospital/.test(text) && role === "admin") {
    return await getAppointmentSummary(role, userId);
  }

  return role === "patient"
    ? "I can help with booking appointments, finding your appointments or records, and contacting your care team. I can't provide medical advice."
    : role === "doctor"
      ? "I can help find your schedule, assigned patient records, and clinical messages. Patient data is limited to your assigned care team."
      : "I can help with operational appointments, access requests, and user permissions. Admin access excludes patient clinical data.";
}

async function getAppointmentSummary(role: PortalRole, userId: string): Promise<string> {
  if (role === "admin") {
    const { count, error } = await supabase
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .gte("start_at", new Date().toISOString());

    if (error) throw error;
    return `There ${count === 1 ? "is" : "are"} ${count ?? 0} upcoming appointment${count === 1 ? "" : "s"} in the hospital schedule. Admin access shows scheduling operations only, not clinical details.`;
  }

  const column = role === "patient" ? "patient_id" : "clinician_id";
  const { data, error } = await supabase
    .from("appointments")
    .select("start_at, visit_mode, status")
    .eq(column, userId)
    .gte("start_at", new Date().toISOString())
    .order("start_at", { ascending: true })
    .limit(5);

  if (error) throw error;
  if (!data?.length) return "You don't have any upcoming appointments in the database.";

  const summary = data.map((appointment) => {
    const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })
      .format(new Date(appointment.start_at));
    const mode = appointment.visit_mode === "virtual" ? "Virtual" : "In person";
    return `• ${date} · ${mode} · ${appointment.status.replaceAll("_", " ")}`;
  });

  return `Here are your next ${summary.length} appointment${summary.length === 1 ? "" : "s"}:\n${summary.join("\n")}`;
}
