"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionProvider } from "next-auth/react";
import { ReactNode } from "react";
import { Toaster } from "sonner"
interface Props {
  children: ReactNode;
}

const AppProvider = ({ children }: Props) => {
  const queryClient = new QueryClient();
  return (
    <QueryClientProvider client={queryClient}>
      {/* Re-reads the session every minute so an admin who was deactivated is signed out. */}
      <SessionProvider refetchInterval={60} refetchOnWindowFocus>
        {children}
      </SessionProvider>

      <Toaster richColors position="top-right" />
    </QueryClientProvider>
  );
};

export default AppProvider;
