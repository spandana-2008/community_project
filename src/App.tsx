/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PortalLanding } from './components/PortalLanding';
import { AdminPortal } from './components/admin/AdminPortal';
import { StudentPortal } from './components/student/StudentPortal';
import type { PortalMode } from './types/library';

function SmartLibraryApp() {
  const [portal, setPortal] = useState<PortalMode>('landing');
  const { user, isAdmin } = useAuth();

  if (portal === 'admin') {
    return <AdminPortal onSwitchPortal={setPortal} />;
  }

  if (portal === 'student') {
    return <StudentPortal onSwitchPortal={setPortal} />;
  }

  return (
    <PortalLanding
      onSelectPortal={setPortal}
      userEmail={user?.email}
      isAdmin={isAdmin}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SmartLibraryApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}
