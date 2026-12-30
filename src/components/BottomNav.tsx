import React from 'react';
import { BookOpen, HardDrive, Layers, Quote } from 'lucide-react';
import type { AppTab } from '../types';

interface BottomNavProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onTabChange }) => {
  return (
    <nav className="bottom-nav" aria-label="التنقل السفلي">
      <button
        type="button"
        className={activeTab === 'library' ? 'active' : ''}
        onClick={() => onTabChange('library')}
      >
        <BookOpen size={20} />
        <span>المكتبة</span>
      </button>
      <button
        type="button"
        className={activeTab === 'map' ? 'active' : ''}
        onClick={() => onTabChange('map')}
      >
        <Layers size={20} />
        <span>الرفوف</span>
      </button>
      <button
        type="button"
        className={activeTab === 'quotes' ? 'active' : ''}
        onClick={() => onTabChange('quotes')}
      >
        <Quote size={20} />
        <span>اقتباسات</span>
      </button>
      <button
        type="button"
        className={activeTab === 'settings' ? 'active' : ''}
        onClick={() => onTabChange('settings')}
      >
        <HardDrive size={20} />
        <span>الحفظ</span>
      </button>
    </nav>
  );
};
