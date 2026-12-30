import React from 'react';
import {
  BookOpen,
  Camera,
  Download,
  HardDrive,
  Layers,
  LogIn,
  LogOut,
  Moon,
  Plus,
  Quote,
  Search,
  Sun,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AppTab, ThemeMode } from '../types';

interface HeaderProps {
  libraryName: string;
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenAdd: () => void;
  onOpenScan: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  user: User | null;
  isLocalMode: boolean;
  personalCloudActive: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  canInstall: boolean;
  onInstallPwa: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  libraryName,
  activeTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  onOpenAdd,
  onOpenScan,
  theme,
  onToggleTheme,
  user,
  isLocalMode,
  personalCloudActive,
  onSignIn,
  onSignOut,
  canInstall,
  onInstallPwa,
}) => {
  return (
    <header className="app-header">
      <div className="header-inner">
        <button
          type="button"
          className="brand-group"
          onClick={() => onTabChange('library')}
          id="brand-home-btn"
        >
          <img
            src="/icons/icon-192.png"
            alt="شعار خِزَانة"
            className="brand-icon"
          />
          <div>
            <div className="brand-title">خِزَانة</div>
            <div className="brand-subtitle">{libraryName || 'مكتبتك الذكية'}</div>
          </div>
        </button>

        <nav className="desktop-nav" aria-label="التنقل الرئيسي">
          <button
            type="button"
            id="nav-library"
            className={`nav-pill ${activeTab === 'library' ? 'active' : ''}`}
            onClick={() => onTabChange('library')}
          >
            <BookOpen size={16} />
            المكتبة
          </button>
          <button
            type="button"
            id="nav-map"
            className={`nav-pill ${activeTab === 'map' ? 'active' : ''}`}
            onClick={() => onTabChange('map')}
          >
            <Layers size={16} />
            خريطة الرفوف
          </button>
          <button
            type="button"
            id="nav-quotes"
            className={`nav-pill ${activeTab === 'quotes' ? 'active' : ''}`}
            onClick={() => onTabChange('quotes')}
          >
            <Quote size={16} />
            الاقتباسات والأمنيات
          </button>
          <button
            type="button"
            id="nav-settings"
            className={`nav-pill ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => onTabChange('settings')}
          >
            <HardDrive size={16} />
            الحفظ والمزامنة
          </button>
        </nav>

        <div className="header-search">
          <Search size={16} className="search-icon" />
          <input
            id="global-search-input"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="ابحث عن كتاب، مؤلف، ديوي، أو رف..."
            aria-label="ابحث في المكتبة"
          />
          {searchQuery && (
            <button
              type="button"
              className="clear-btn"
              onClick={() => onSearchChange('')}
              aria-label="مسح البحث"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div className="header-actions">
          {canInstall && (
            <button
              type="button"
              className="icon-btn"
              onClick={onInstallPwa}
              title="تثبيت التطبيق على جهازك"
              aria-label="تثبيت التطبيق"
              id="install-pwa-header-btn"
            >
              <Download size={17} />
            </button>
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'الوضع النهاري' : 'الوضع المسائي'}
            aria-label="تبديل المظهر"
            id="theme-toggle-btn"
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <button
            type="button"
            className="btn btn-brass btn-sm"
            onClick={onOpenScan}
            id="open-scan-cover-btn"
            title="تصوير غلاف كتاب وتعبئة بياناته آلياً"
          >
            <Camera size={16} />
            <span className="hide-xs">تصوير غلاف</span>
          </button>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onOpenAdd}
            id="open-add-book-btn"
          >
            <Plus size={16} />
            <span className="hide-xs">إضافة كتاب</span>
          </button>

          {isLocalMode ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onTabChange('settings')}
              id="personal-cloud-status-btn"
              title="إعدادات الحفظ المحلي وسحابتي الخاصة"
            >
              <HardDrive size={15} />
              <span>{personalCloudActive ? 'سحابتي' : 'حفظ محلي'}</span>
            </button>
          ) : user ? (
            <button
              type="button"
              className="avatar-btn"
              onClick={onSignOut}
              title={`تسجيل الخروج (${user.email || ''})`}
              id="sign-out-btn"
            >
              {user.photoURL ? (
                <img src={user.photoURL} alt="" className="avatar-img" />
              ) : (
                <LogOut size={15} />
              )}
              <LogOut size={14} />
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onSignIn}
              id="sign-in-btn"
            >
              <LogIn size={15} />
              <span>دخول</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
