/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CommandPalette } from './components/CommandPalette';
import { ImportModal } from './components/ImportModal';
import { InspectorDrawer } from './components/InspectorDrawer';
import { Sidebar } from './components/Sidebar';
import { ToastStack } from './components/ToastStack';
import { TopBar } from './components/TopBar';
import { AccountSyncView } from './components/views/AccountSyncView';
import { ArtistsView } from './components/views/ArtistsView';
import { LibraryView } from './components/views/LibraryView';
import { LikesSyncView } from './components/views/LikesSyncView';
import { OmvAtvView } from './components/views/OmvAtvView';
import { OverviewView } from './components/views/OverviewView';
import { PlaylistsView } from './components/views/PlaylistsView';
import { QueueView } from './components/views/QueueView';
import { SmartRulesView } from './components/views/SmartRulesView';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';

function WorkspaceShell() {
  const { activeView, inspectedTrackId } = useWorkspace();

  const renderView = () => {
    switch (activeView) {
      case 'overview':
        return <OverviewView />;
      case 'sync':
        return <AccountSyncView />;
      case 'library':
        return <LibraryView />;
      case 'omv-atv':
        return <OmvAtvView />;
      case 'likes':
        return <LikesSyncView />;
      case 'artists':
        return <ArtistsView />;
      case 'playlists':
        return <PlaylistsView />;
      case 'smart-rules':
        return <SmartRulesView />;
      case 'queue':
        return <QueueView />;
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#0B0D11] text-[#F1F5F9] flex">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        <TopBar />
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <main className="flex-1 min-w-0 h-full overflow-y-auto">{renderView()}</main>
          {inspectedTrackId && <InspectorDrawer />}
        </div>
      </div>
      <CommandPalette />
      <ImportModal />
      <ToastStack />
    </div>
  );
}

export default function App() {
  return (
    <WorkspaceProvider>
      <WorkspaceShell />
    </WorkspaceProvider>
  );
}
