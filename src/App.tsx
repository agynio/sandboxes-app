import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from '@/layout/AppLayout';
import { OrganizationLanding } from '@/pages/OrganizationLanding';
import { NewSandboxPage } from '@/pages/NewSandboxPage';
import { SandboxDetailPage } from '@/pages/SandboxDetailPage';
import { SandboxesPage } from '@/pages/SandboxesPage';

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<OrganizationLanding />} />
        <Route path="organizations/:orgId/sandboxes" element={<SandboxesPage />} />
        <Route path="organizations/:orgId/sandboxes/new" element={<NewSandboxPage />} />
        <Route path="organizations/:orgId/sandboxes/:sandboxId" element={<SandboxDetailPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
