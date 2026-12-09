import React from 'react';
import { Loader2 } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PersonaProvider, usePersona } from './context/PersonaContext';
import { LandingPage } from './components/LandingPage';
import { OnboardingFlow } from './components/OnboardingFlow';
import { AppShell } from './components/AppShell';
import { AssistantView } from './components/AssistantView';
import { HistoryView } from './components/HistoryView';
import { CalendarView } from './components/CalendarView';
import { AgentCenterView } from './components/AgentCenterView';
import { WorkspacesView } from './components/WorkspacesView';
import { MemoryView } from './components/MemoryView';
import { PrivateVaultView } from './components/PrivateVaultView';
import { DocumentsView } from './components/DocumentsView';
import { RemindersView } from './components/RemindersView';
import { ActivityView } from './components/ActivityView';
import { NightlyReviewView } from './components/NightlyReviewView';
import { GoalsView } from './components/GoalsView';
import { ExpensesView } from './components/ExpensesView';
import { StudyTutorView } from './components/StudyTutorView';
import { WorkflowsView } from './components/WorkflowsView';
import { SystemGuardianView } from './components/SystemGuardianView';
import { SecurityCenterView } from './components/SecurityCenterView';
import { VoiceSettingsView } from './components/VoiceSettingsView';
import { SettingsView } from './components/SettingsView';
import { HelpSupportView } from './components/HelpSupportView';
import { PlayZoneView } from './components/PlayZoneView';
import { VoiceLauncherView } from './components/VoiceLauncherView';

function PersonaRouter() {
  const { authReady, isAuthenticated, profile, activePage } = usePersona();

  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-[#090E1C] text-slate-600 dark:text-[#8EA6C5]">
        <Loader2 className="w-6 h-6 animate-spin text-[#38D9FF]" />
        <p className="text-xs font-mono tracking-wide">Initializing NEXORA AI...</p>
      </div>
    );
  }

  if (!isAuthenticated || !profile) {
    return <LandingPage />;
  }

  if (!profile.onboardingCompleted) {
    return <OnboardingFlow />;
  }

  const renderActivePage = () => {
    switch (activePage) {
      case 'assistant':
        return <AssistantView />;
      case 'play-zone':
        return <PlayZoneView />;
      case 'voice-launcher':
        return <VoiceLauncherView />;
      case 'history':
        return <HistoryView />;
      case 'calendar':
        return <CalendarView />;
      case 'agents':
        return <AgentCenterView />;
      case 'workspaces':
        return <WorkspacesView />;
      case 'memory':
        return <MemoryView />;
      case 'vault':
        return <PrivateVaultView />;
      case 'documents':
        return <DocumentsView />;
      case 'reminders':
        return <RemindersView />;
      case 'activity':
        return <ActivityView />;
      case 'nightly-review':
        return <NightlyReviewView />;
      case 'goals':
        return <GoalsView />;
      case 'expenses':
        return <ExpensesView />;
      case 'study-tutor':
        return <StudyTutorView />;
      case 'workflows':
        return <WorkflowsView />;
      case 'guardian':
        return <SystemGuardianView />;
      case 'security':
        return <SecurityCenterView />;
      case 'voice-settings':
        return <VoiceSettingsView />;
      case 'settings':
        return <SettingsView />;
      case 'help':
        return <HelpSupportView />;
      default:
        return <AssistantView />;
    }
  };

  return <AppShell>{renderActivePage()}</AppShell>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <PersonaProvider>
        <PersonaRouter />
      </PersonaProvider>
    </ErrorBoundary>
  );
}
