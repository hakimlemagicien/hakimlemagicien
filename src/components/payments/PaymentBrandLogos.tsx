import { cn } from "@/lib/utils";

/** Brand marks for the "coming soon" card methods. Inline SVG: no network, no layout shift. */

function Badge({
  children,
  className,
  label,
}: {
  children: React.ReactNode;
  className?: string;
  label: string;
}) {
  return (
    <span
      role="img"
      aria-label={label}
      dir="ltr"
      className={cn(
        "inline-grid h-8 w-12 shrink-0 place-items-center rounded-md border border-[#E8E4DE] bg-white",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function VisaLogo({ className }: { className?: string }) {
  return (
    <Badge label="Visa" className={className}>
      <svg viewBox="0 0 48 16" className="h-3.5 w-10" aria-hidden style={{ direction: "ltr" }}>
        <text
          x="24"
          y="13.5"
          textAnchor="middle"
          fontFamily="Arial Black, Arial, sans-serif"
          fontSize="16"
          fontStyle="italic"
          fontWeight="900"
          fill="#1A1F71"
          letterSpacing="-0.5"
        >
          VISA
        </text>
      </svg>
    </Badge>
  );
}

export function MastercardLogo({ className }: { className?: string }) {
  return (
    <Badge label="Mastercard" className={className}>
      <svg viewBox="0 0 32 20" className="h-5 w-8" aria-hidden style={{ direction: "ltr" }}>
        <circle cx="12" cy="10" r="8" fill="#EB001B" />
        <circle cx="20" cy="10" r="8" fill="#F79E1B" />
        <path d="M16 3.07a8 8 0 0 1 0 13.86 8 8 0 0 1 0-13.86z" fill="#FF5F00" />
      </svg>
    </Badge>
  );
}

export function ApplePayLogo({ className }: { className?: string }) {
  return (
    <Badge label="Apple Pay" className={className}>
      <svg viewBox="0 0 44 18" className="h-4 w-10" aria-hidden style={{ direction: "ltr" }}>
        <path
          fill="#000"
          d="M8.1 3.2c.5-.6.8-1.4.7-2.2-.7 0-1.6.5-2.1 1.1-.5.5-.9 1.4-.8 2.2.8.1 1.6-.4 2.2-1.1zm.7 1.2c-1.2-.1-2.2.7-2.8.7-.6 0-1.4-.6-2.4-.6C2.4 4.5 1.3 5.3.7 6.4c-1.3 2.2-.3 5.5.9 7.3.6.9 1.3 1.8 2.3 1.8.9 0 1.2-.6 2.3-.6s1.4.6 2.4.6 1.6-.9 2.2-1.8c.7-1 1-2 1-2.1 0 0-1.9-.8-2-3 0-1.9 1.5-2.7 1.6-2.8-.9-1.3-2.2-1.4-2.6-1.4z"
        />
        <text
          x="14"
          y="14"
          fontFamily="-apple-system, Helvetica, Arial, sans-serif"
          fontSize="12.5"
          fontWeight="600"
          fill="#000"
        >
          Pay
        </text>
      </svg>
    </Badge>
  );
}

export function GooglePayLogo({ className }: { className?: string }) {
  return (
    <Badge label="Google Pay" className={className}>
      <svg viewBox="0 0 44 18" className="h-4 w-10" aria-hidden style={{ direction: "ltr" }}>
        <g transform="translate(1 2)" fill="none" strokeWidth="2.6">
          <path d="M13 7a6.5 6.5 0 0 0-1.6-4.3" stroke="#4285F4" />
          <path d="M11.4 2.7A6.5 6.5 0 0 0 1.4 4.2" stroke="#EA4335" />
          <path d="M1.4 4.2a6.5 6.5 0 0 0 0 5.6" stroke="#FBBC04" />
          <path d="M1.4 9.8a6.5 6.5 0 0 0 11.1 0" stroke="#34A853" />
          <path d="M12.5 9.8A6.5 6.5 0 0 0 13 7H7" stroke="#4285F4" />
        </g>
        <text
          x="17"
          y="14"
          fontFamily="Roboto, Arial, sans-serif"
          fontSize="12.5"
          fontWeight="500"
          fill="#5F6368"
        >
          Pay
        </text>
      </svg>
    </Badge>
  );
}

export function PaymentBrandLogo({
  methodKey,
  className,
}: {
  methodKey: string;
  className?: string;
}) {
  switch (methodKey) {
    case "visa":
      return <VisaLogo className={className} />;
    case "mastercard":
      return <MastercardLogo className={className} />;
    case "apple_pay":
      return <ApplePayLogo className={className} />;
    case "google_pay":
      return <GooglePayLogo className={className} />;
    default:
      return null;
  }
}
