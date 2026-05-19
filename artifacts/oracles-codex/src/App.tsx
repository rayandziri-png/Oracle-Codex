import { useEffect, useRef } from "react";
import {
  ClerkProvider,
  SignIn,
  SignUp,
  Show,
  useClerk,
  useUser,
} from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { dark } from "@clerk/themes";
import { Switch, Route, useLocation, Router as WouterRouter, Redirect } from "wouter";
import { useQueryClient, QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import Oracle from "./Oracle";
import "./index.css";

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);

const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

if (!clerkPubKey) {
  throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY");
}

const clerkAppearance = {
  baseTheme: dark,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: "#c9a84c",
    colorForeground: "#e8e0d0",
    colorMutedForeground: "#b8ae9c",
    colorDanger: "#c0596e",
    colorBackground: "#13101a",
    colorInput: "#1a1520",
    colorInputForeground: "#e8e0d0",
    colorNeutral: "#3a2e50",
    fontFamily: "'IM Fell English', Georgia, serif",
    borderRadius: "2px",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "w-[440px] max-w-full overflow-hidden",
    card: "!shadow-none !border-0 !rounded-none",
    footer: "!shadow-none !border-0 !rounded-none",
    headerTitle: { fontFamily: "'Cinzel Decorative', serif", color: "#c9a84c", letterSpacing: "0.05em" },
    headerSubtitle: { color: "#b8ae9c", fontStyle: "italic" },
    socialButtonsBlockButtonText: { color: "#e8e0d0" },
    socialButtonsBlockButton: { borderColor: "#3a2e50", backgroundColor: "#1a1520" },
    formFieldLabel: { color: "#b8ae9c" },
    formFieldInput: { backgroundColor: "#1a1520", borderColor: "#3a2e50", color: "#e8e0d0" },
    formButtonPrimary: { backgroundColor: "#c9a84c", color: "#0d0b0f", fontFamily: "'Cinzel Decorative', serif", fontSize: "0.7rem", letterSpacing: "0.2em" },
    footerActionLink: { color: "#c9a84c" },
    footerActionText: { color: "#b8ae9c" },
    footerAction: { borderTopColor: "#3a2e50" },
    dividerText: { color: "#b8ae9c" },
    dividerLine: { backgroundColor: "#3a2e50" },
    identityPreviewEditButton: { color: "#c9a84c" },
    formFieldSuccessText: { color: "#c9a84c" },
    alertText: { color: "#e8e0d0" },
    alert: { borderColor: "#3a2e50", backgroundColor: "#1a1520" },
    logoBox: { justifyContent: "center" },
    logoImage: { height: "48px" },
    otpCodeFieldInput: { borderColor: "#3a2e50", backgroundColor: "#1a1520", color: "#e8e0d0" },
    formFieldRow: {},
    main: {},
  },
};

function SignInPage() {
  return (
    <div className="auth-page">
      <SignIn
        routing="path"
        path={`${basePath}/sign-in`}
        signUpUrl={`${basePath}/sign-up`}
        appearance={clerkAppearance}
      />
    </div>
  );
}

function SignUpPage() {
  return (
    <div className="auth-page">
      <SignUp
        routing="path"
        path={`${basePath}/sign-up`}
        signInUrl={`${basePath}/sign-in`}
        appearance={clerkAppearance}
      />
    </div>
  );
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (
        prevUserIdRef.current !== undefined &&
        prevUserIdRef.current !== userId
      ) {
        qc.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, qc]);

  return null;
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();

  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: {
          start: {
            title: "The Oracle Awaits",
            subtitle: "Enter to receive wisdom beyond measure",
          },
        },
        signUp: {
          start: {
            title: "Open the Codex",
            subtitle: "Inscribe your name in the ancient record",
          },
        },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <ClerkQueryClientCacheInvalidator />
        <Switch>
          <Route path="/" component={Oracle} />
          <Route path="/sign-in/*?" component={SignInPage} />
          <Route path="/sign-up/*?" component={SignUpPage} />
        </Switch>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

export default function App() {
  return (
    <WouterRouter base={basePath}>
      <ClerkProviderWithRoutes />
    </WouterRouter>
  );
}
