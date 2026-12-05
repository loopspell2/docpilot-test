import { useState } from 'react';
import { tokenStore } from './api';
import Login from './Login';
import Dashboard from './Dashboard';

export default function App() {
  const [loggedIn, setLoggedIn] = useState(Boolean(tokenStore.get()));

  if (!loggedIn) return <Login onLogin={() => setLoggedIn(true)} />;
  return (
    <Dashboard
      onLogout={() => {
        tokenStore.clear();
        setLoggedIn(false);
      }}
    />
  );
}
