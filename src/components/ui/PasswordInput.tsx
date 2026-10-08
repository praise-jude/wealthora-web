"use client";

import { useState, type InputHTMLAttributes } from "react";
import { FaEye, FaEyeSlash } from "react-icons/fa6";
import { cn } from "./cn";

/** A password (or PIN) box with an eye button to show or hide what was typed. Takes the same props as an <input>. */
export function PasswordInput({ className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block w-full">
      <input {...props} type={show ? "text" : "password"} className={cn(className, "w-full pr-11")} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Hide password" : "Show password"}
        aria-pressed={show}
        title={show ? "Hide" : "Show"}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted hover:text-orange"
      >
        {show ? <FaEyeSlash aria-hidden /> : <FaEye aria-hidden />}
      </button>
    </span>
  );
}
