import React from "react";
import { AppShell } from "./app/AppShell";
import { AppProvider } from "./state/AppContext";

export function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}

export default App;
