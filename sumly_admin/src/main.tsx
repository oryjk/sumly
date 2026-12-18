import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';

// 最外层的错误边界：App 自身渲染出错时兜底显示出错卡片（这时没有顶栏，只能重新加载），不白屏。
// 壳子内容区另有一层边界，出错时顶栏还在。
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <StrictMode>
      <App />
    </StrictMode>
  </ErrorBoundary>,
);
