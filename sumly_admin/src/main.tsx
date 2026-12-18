import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { clearAdminSession } from '@/lib/authSession';

// 最外层的错误边界：App 自身渲染出错时兜底显示出错卡片，不白屏。这一层没有顶栏，所以给卡片一个
// 「退出登录」：清掉本标签页的会话后重新加载，回到登录页。App 若是带着当前会话反复出错，
// 只靠重新加载走不出去。
// 壳子内容区另有一层边界，出错时顶栏还在。
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary
    onLogout={() => {
      clearAdminSession();
      window.location.reload();
    }}
  >
    <StrictMode>
      <App />
    </StrictMode>
  </ErrorBoundary>,
);
