import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Register() {
  const { register, user } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"citizen" | "responder" | "admin">("citizen");
  const [error, setError] = useState("");

  if (user) return <Navigate to="/" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      await register(name, email, password, role);
      navigate("/");
    } catch {
      setError("Unable to register. The email may already be in use.");
    }
  };

  const inputClass = "w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100 outline-none focus:border-cyan-400";

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-slate-100">
      <form onSubmit={submit} className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-8 shadow-2xl">
        <p className="text-xs font-semibold tracking-[0.3em] text-cyan-400">RESCUE GRID</p>
        <h1 className="mb-6 mt-2 text-3xl font-bold">Create operator account</h1>
        <label className="mb-4 block text-sm text-slate-300">Name
          <input className={`${inputClass} mt-1`} value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label className="mb-4 block text-sm text-slate-300">Email
          <input className={`${inputClass} mt-1`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="mb-4 block text-sm text-slate-300">Password
          <input className={`${inputClass} mt-1`} type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <label className="mb-5 block text-sm text-slate-300">Role
          <select className={`${inputClass} mt-1`} value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            <option value="citizen">Citizen</option>
            <option value="responder">Responder</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        {error && <p className="mb-4 text-sm text-red-400">{error}</p>}
        <button className="w-full rounded-md bg-cyan-500 py-2.5 font-semibold text-slate-950 hover:bg-cyan-400">Register</button>
        <p className="mt-5 text-center text-sm text-slate-400">Already registered? <Link className="text-cyan-400" to="/login">Sign in</Link></p>
      </form>
    </main>
  );
}
