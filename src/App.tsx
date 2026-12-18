import { ErrorBoundary } from './components/ErrorBoundary';
import { PantryProvider, usePantry } from './context/PantryContext';
import { AppShell } from './components/AppShell';
import { RecipeDetailModal } from './components/RecipeDetailModal';
import { ToastStack } from './components/Toast';
import { DashboardPage } from './pages/DashboardPage';
import { KitchenPage } from './pages/KitchenPage';
import { RecipesPage } from './pages/RecipesPage';
import { PlannerPage } from './pages/PlannerPage';
import { ShoppingPage } from './pages/ShoppingPage';
import { AssistantPage } from './pages/AssistantPage';
import { ProgressPage } from './pages/ProgressPage';
import { SettingsPage } from './pages/SettingsPage';
import { LoginPage } from './pages/LoginPage';

function ActivePageRouter() {
  const { activePage } = usePantry();

  switch (activePage) {
    case 'dashboard':
      return <DashboardPage />;
    case 'kitchen':
      return <KitchenPage />;
    case 'recipes':
      return <RecipesPage />;
    case 'planner':
      return <PlannerPage />;
    case 'shopping':
      return <ShoppingPage />;
    case 'assistant':
      return <AssistantPage />;
    case 'progress':
      return <ProgressPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <DashboardPage />;
  }
}

function AppContent() {
  const { showLoginPage } = usePantry();

  if (showLoginPage) {
    return (
      <>
        <LoginPage />
        <ToastStack />
      </>
    );
  }

  return (
    <>
      <AppShell>
        <ActivePageRouter />
      </AppShell>
      <RecipeDetailModal />
      <ToastStack />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PantryProvider>
        <AppContent />
      </PantryProvider>
    </ErrorBoundary>
  );
}
