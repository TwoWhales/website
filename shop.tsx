import React from 'react';
import ReactDOM from 'react-dom/client';
import ShopPage from './ShopPage';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <ShopPage />
  </React.StrictMode>
);
