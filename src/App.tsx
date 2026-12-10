import { useRoute } from './app/router';
import { useStore } from './app/store';
import { Activity } from './screens/Activity';
import { ExpenseDetail } from './screens/ExpenseDetail';
import { ExpenseForm } from './screens/ExpenseForm';
import { EditGroup, NewGroup } from './screens/GroupForm';
import { GroupView } from './screens/GroupView';
import { Home } from './screens/Home';
import { Join } from './screens/Join';
import { Profile } from './screens/Profile';
import { Search } from './screens/Search';
import { ReceiveTransfer } from './screens/ReceiveTransfer';
import { QuickAdd } from './screens/Home';
import { Welcome } from './screens/Welcome';
import { CelebrationHost, Loading, ToastHost } from './ui/ui';
import { Onboarding, needsOnboarding } from './ui/Onboarding';
import { useEffect, useState } from 'react';
import { initErrorReports } from './app/errorReports';
import { initPush } from './app/push';
import { t } from './i18n/i18n';

export function App() {
  const { session, repo } = useStore();
  const route = useRoute();
  const [onboarding, setOnboarding] = useState(needsOnboarding);
  useEffect(() => {
    if (session) initErrorReports(repo);
    if (session) void initPush(repo).catch((e) => console.warn('push', e));
  }, [repo, session]);
  if (session === undefined) return <Loading />;
  return (
    <div className="app">
      {repo.mode === 'local' && session && <div className="local-banner">{t('Modo local · los datos quedan solo en este navegador')}</div>}
      {session ? <Screen route={route} /> : <Welcome />}
      {session && onboarding && <Onboarding onDone={() => setOnboarding(false)} />}
      <ToastHost />
      <CelebrationHost />
    </div>
  );
}

function Screen({ route }: { route: ReturnType<typeof useRoute> }) {
  const [a, b, c, d, e] = route.path;
  if (a === 'activity') return <Activity />;
  if (a === 'profile') return <Profile />;
  if (a === 'search') return <Search />;
  if (a === 'transfer' && b) return <ReceiveTransfer code={b} />;
  if (a === 'add') return <QuickAdd />;
  if (a === 'new') return <NewGroup />;
  if (a === 'join' && b) return <Join groupId={b} code={c} />;
  if (a === 'g' && b) {
    if (c === 'edit') return <EditGroup groupId={b} />;
    if (c === 'add') return <ExpenseForm groupId={b} duplicateOf={route.query.get('dup') ?? undefined} />;
    if (c === 'e' && d && e === 'edit') return <ExpenseForm groupId={b} expenseId={d} />;
    if (c === 'e' && d) return <ExpenseDetail groupId={b} expenseId={d} />;
    return <GroupView id={b} route={route} />;
  }
  return <Home />;
}
