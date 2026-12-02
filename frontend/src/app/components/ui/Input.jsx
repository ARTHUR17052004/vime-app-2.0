"use client";

export default function Input({
  label,

  error,

  helperText,

  required = false,

  leftIcon,

  rightIcon,

  type = "text",

  size = "md",

  variant = "default",

  fullWidth = true,

  className = "",

  ...props
}) {
  const sizes = {
    sm: "h-10 text-sm",
    md: "h-12 text-sm",
    lg: "h-14 text-base",
  };

  const variants = {
    default: `
      bg-[var(--surface-2)]
      backdrop-blur-xl
      border-[var(--border-token)]
    `,

    glass: `
      bg-[var(--surface-2)]
      backdrop-blur-2xl
      border-[var(--border-token)]
    `,
  };

  return (
    <div
      className={`
        space-y-2
        ${fullWidth ? "w-full" : ""}
      `}
    >
      {label && (
        <label
          className="
            flex
            items-center
            gap-1

            text-sm
            font-semibold

            text-[var(--text-muted)]
          "
        >
          {label}

          {required && (
            <span className="text-red-400">*</span>
          )}
        </label>
      )}

      <div className="relative">

        {leftIcon && (
          <div
            className="
              absolute
              left-4
              top-1/2
              -translate-y-1/2
              text-[var(--text-faint)]
            "
          >
            {leftIcon}
          </div>
        )}

        <input
          type={type}
          {...props}
          onWheel={
            type === "number"
              ? (e) => {
                  // Campo numérico focado + rodinha do mouse em cima muda o
                  // valor em 1 por "clique" de scroll (padrão do Chrome/Edge)
                  // -- bug relatado em 02/12/2026: editar o aluguel da kitnet
                  // e o valor salvar 1 ou 2 a menos, sem ninguém ter digitado
                  // isso. Tira o foco assim que o scroll chega, antes de
                  // mudar o valor.
                  e.target.blur();
                  props.onWheel?.(e);
                }
              : props.onWheel
          }
          className={`
            ${fullWidth ? "w-full" : ""}

            ${sizes[size]}

            rounded-xl

            border

            ${variants[variant]}

            text-[var(--text)]

            placeholder:text-[var(--text-faint)]

            outline-none

            transition-all
            duration-300

            ${
              leftIcon
                ? "pl-11"
                : "pl-4"
            }

            ${
              rightIcon
                ? "pr-11"
                : "pr-4"
            }

            py-3

            ${
              error
                ? `
                  border-red-500/40
                  focus:border-red-400
                  focus:ring-2
                  focus:ring-red-500/20
                `
                : `
                  hover:border-emerald-500/20
                  focus:border-emerald-500/40
                  focus:ring-2
                  focus:ring-emerald-500/20
                `
            }

            ${
              props.disabled
                ? `
                  opacity-50
                  cursor-not-allowed
                `
                : ""
            }

            ${className}
          `}
        />

        {rightIcon && (
          <div
            className="
              absolute
              right-4
              top-1/2
              -translate-y-1/2
              text-[var(--text-faint)]
            "
          >
            {rightIcon}
          </div>
        )}

      </div>

      {helperText && !error && (
        <p className="text-xs text-[var(--text-faint)]">
          {helperText}
        </p>
      )}

      {error && (
        <p className="text-xs font-medium text-red-400">
          {error}
        </p>
      )}

    </div>
  );
}