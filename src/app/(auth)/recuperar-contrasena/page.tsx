"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";

const schema = yup.object({ email: yup.string().email("Ingresá un correo válido").required("El correo es obligatorio") });
type Values = yup.InferType<typeof schema>;

export default function RequestPasswordResetPage() {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Values>({ resolver: yupResolver(schema) });
  useEffect(() => {
    fetch("/api/auth/password-reset/availability", { cache: "no-store" })
      .then(async (response) => response.ok && (await response.json()).enabled === true)
      .then(setAvailable).catch(() => setAvailable(false));
  }, []);

  async function submit(values: Values) {
    setError("");
    try {
      const response = await fetch("/api/auth/password-reset/request", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values), cache: "no-store",
      });
      if (response.status === 202) setSent(true);
      else if (response.status === 429) setError("Demasiadas solicitudes. Intentá nuevamente en unos minutos.");
      else setError("No se pudo procesar la solicitud. Intentá nuevamente más tarde.");
    } catch { setError("No se pudo conectar con el servidor. Intentá nuevamente más tarde."); }
  }

  return <main className="min-h-[calc(100dvh-4rem)] bg-gray-800 text-neutral-100 grid place-items-center px-4">
    <section className="w-full max-w-md rounded-2xl border border-neutral-800 bg-neutral-900/90 p-6 sm:p-8 shadow-2xl">
      <h1 className="text-2xl font-semibold">Recuperar contraseña</h1>
      {available === false && <p className="mt-4 text-amber-200">La recuperación por correo todavía no está disponible. Contactá a un administrador.</p>}
      {sent ? <p role="status" className="mt-4 text-emerald-200">Si el correo corresponde a una cuenta habilitada, recibirás un enlace para recuperar tu contraseña. Revisá también la carpeta de correo no deseado.</p>
        : available && <form onSubmit={handleSubmit(submit)} className="mt-5 space-y-4" noValidate>
          <div><label htmlFor="email" className="block text-sm text-neutral-300">Correo electrónico</label>
            <input id="email" type="email" autoComplete="email" {...register("email")}
              className="mt-1 w-full rounded-xl bg-neutral-800 border border-neutral-700 px-3 py-2 outline-none focus:border-amber-400" />
            {errors.email && <p className="mt-1 text-sm text-red-300">{errors.email.message}</p>}</div>
          {error && <p role="alert" className="text-red-300">{error}</p>}
          <button disabled={isSubmitting} type="submit" className="w-full rounded-xl bg-white text-neutral-900 py-2 font-semibold disabled:opacity-60">
            {isSubmitting ? "Enviando…" : "Solicitar enlace"}</button>
        </form>}
      <Link href="/login" className="mt-5 inline-block text-amber-300 underline hover:text-amber-200">Volver al inicio de sesión</Link>
    </section>
  </main>;
}
