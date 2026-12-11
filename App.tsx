import React from 'react';
import AppShell, { BootError, BootScreen } from './components/AppShell';
import { useDocumentPipeline } from './hooks/useDocumentPipeline';
import { useVaultSession } from './hooks/useVaultSession';

/**
 * Thin shell: vault hydration and the document pipeline live in hooks.
 * This component only chooses the boot screen vs the main shell.
 */
const App: React.FC = () => {
  const session = useVaultSession();
  const pipeline = useDocumentPipeline(session);

  if (session.bootError) {
    return <BootError message={session.bootError} />;
  }

  if (!session.isSystemReady) {
    return <BootScreen />;
  }

  return <AppShell session={session} pipeline={pipeline} />;
};

export default App;
