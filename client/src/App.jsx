import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Layout from './Layout';
import { useAuth } from './auth';
import { Loading, Empty } from './components';
import Home from './pages/Home';
import { Login, Register, VerifyEmail, ForgotPassword, ResetPassword } from './pages/Auth';
import { Courses, ModulePage, LessonPage } from './pages/Courses';
import { Quran, SurahPage } from './pages/Quran';
import Prayer from './pages/Prayer';
import { Tahara, History, SearchPage } from './pages/Topics';
import Duas from './pages/Duas';
import Hadiths from './pages/Hadiths';
import { People, PersonPage } from './pages/People';
import Progress from './pages/Progress';
import Assistant from './pages/Assistant';
import Profile from './pages/Profile';
const Admin = lazy(() => import('./pages/Admin'));

function Private({ children, roles }) {
  const { user, loading } = useAuth(); const loc = useLocation();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (roles && !roles.includes(user.role)) return <Empty icon="admin" title="Нет доступа">Этот раздел доступен только администраторам.</Empty>;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="courses" element={<Courses />} />
        <Route path="courses/lesson/:id" element={<LessonPage />} />
        <Route path="courses/:id" element={<ModulePage />} />
        <Route path="quran" element={<Quran />} />
        <Route path="quran/:n" element={<SurahPage />} />
        <Route path="prayer" element={<Prayer />} />
        <Route path="tahara" element={<Tahara />} />
        <Route path="duas" element={<Duas />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="hadiths" element={<Hadiths />} />
        <Route path="history" element={<History />} />
        <Route path="people" element={<People />} />
        <Route path="people/:id" element={<PersonPage />} />
        <Route path="progress" element={<Private><Progress /></Private>} />
        <Route path="assistant" element={<Private><Assistant /></Private>} />
        <Route path="profile" element={<Private><Profile /></Private>} />
        <Route path="admin" element={<Private roles={['admin', 'editor']}><Suspense fallback={<Loading />}><Admin /></Suspense></Private>} />
        <Route path="*" element={<Empty icon="search" title="Страница не найдена"><a href="/">На главную</a></Empty>} />
      </Route>
    </Routes>
  );
}
