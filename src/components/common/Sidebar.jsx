import React from 'react';
import { useApp } from '../../context/AppContext';
import { CellCitedMark, NavIcon } from './Icons';
import HamburgerIcon from './HamburgerIcon';
import { LuPlus } from 'react-icons/lu';
import './Sidebar.css';

export default function Sidebar() {
  const { view, setView, syncWithBackend, handleLogout, sidebarCollapsed, toggleSidebar, currentUser } = useApp();

  const isExpanded = !sidebarCollapsed;

  const handleToggle = (e) => {
    e.stopPropagation();
    toggleSidebar();
  };

  const navItems = [
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'patients', label: 'Patients & Registration' },
    { key: 'newreport', label: 'Test Booking' },
    { key: 'billing', label: 'Billing & Invoicing' },
    { key: 'results', label: 'Result Entry' },
    { key: 'reports', label: 'Reports & Delivery' },
    { key: 'doctors', label: 'Referring Doctors' },
    { key: 'tests', label: 'Test Catalogue' },
    { key: 'business', label: 'Business Reports' },
    { key: 'profile', label: 'Laboratory Profile' },
    { key: 'setting', label: 'System Settings' },
    ...(currentUser?.role === 'administrator' ? [{ key: 'reportlayout', label: 'Report Layout Settings', nested: true }] : []),
    // { key: 'logout', label: 'Log out' },
  ];

  const handleNavClick = (key) => {
    const path = key === 'reportlayout' ? '/setting/report-layout' : key === 'tests' ? '/test-catalogue' : (key === 'dashboard' ? '/' : `/${key}`);
    window.history.pushState({}, '', path);
    if (key === view && key !== 'tests') syncWithBackend?.(key);
    else setView(key);
  };

  return (
    <div
      className={`sidebar-track ${sidebarCollapsed ? 'is-collapsed' : 'is-expanded'}`}
    >
      <aside
        className={`sidebar-aside ${sidebarCollapsed ? 'is-collapsed' : 'is-expanded'}`}
      >
        {/* Top Header with Hamburger Icon and Brand */}
        <div className="sidebar-header">
          {isExpanded ? (
            <div className="brand-expanded-area">
              <CellCitedMark compact />
              <button
                type="button"
                className="sidebar-toggle-btn"
                onClick={handleToggle}
                aria-label={sidebarCollapsed ? 'Lock sidebar open' : 'Collapse to icon rail'}
                title={sidebarCollapsed ? 'Lock sidebar open' : 'Collapse to icon rail'}
              >
                <HamburgerIcon size={20} />
              </button>
            </div>
          ) : (
            <div className="brand-collapsed-area">
              <button
                type="button"
                className="sidebar-toggle-btn-collapsed"
                onClick={handleToggle}
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <HamburgerIcon size={20} />
              </button>
            </div>
          )}
        </div>

        {/* Labsmart-style Blue Action Button (+) */}
        <div className="sidebar-quick-action">
          <button
            type="button"
            className="sidebar-action-btn"
            onClick={() => handleNavClick('patients')}
            title="New Test Booking / Patient Registration (+)"
          >
            <LuPlus className="action-plus-icon" />
            {isExpanded && <span className="action-btn-text">New Booking</span>}
          </button>
        </div>

        {/* Navigation List */}
        <nav className="sidebar-nav">
          {navItems.map(({ key, label, nested }) => {
            const isActive = view === key;
            return (
              <button
                key={key}
                type="button"
                className={`sidebar-nav-item ${nested && isExpanded ? 'sidebar-settings-child' : ''} ${isActive ? 'active' : ''}`}
                onClick={() => handleNavClick(key)}
                title={!isExpanded ? label : undefined}
              >
                <span className="sidebar-icon-wrapper">
                  <NavIcon name={nested ? 'setting' : key} />
                </span>
                {isExpanded && <span className="sidebar-nav-label">{label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Footer Area with Logout and Credit */}
        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-nav-item logout"
            onClick={handleLogout}
            title="Log out"
          >
            <span className="sidebar-icon-wrapper">
              <NavIcon name="logout" />
            </span>
            {isExpanded && <span className="sidebar-nav-label">Log out</span>}
          </button>
          {isExpanded && (
            <div className="aarnex-credit">
              <span>Created &amp; Designed by</span>
              <span className="aarnex-logo-frame">
                <img src="/aarnex-tech-logo.jpeg" alt="Aarnex Tech" />
              </span>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
