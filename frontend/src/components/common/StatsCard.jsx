import React, { isValidElement } from 'react';
import { classNames } from '../../utils/helpers';
import { FiTrendingUp, FiTrendingDown } from 'react-icons/fi';

const renderIcon = (icon, defaultClass) => {
  if (!icon) return null;
  if (isValidElement(icon)) {
    return React.cloneElement(icon, {
      className: classNames(defaultClass, icon.props?.className)
    });
  }
  if (typeof icon === 'function' || typeof icon === 'object') {
    const IconComponent = icon;
    return <IconComponent className={defaultClass} />;
  }
  return null;
};

const StatsCard = ({ 
  title, 
  value, 
  change, 
  isPositiveChange, 
  icon: Icon,
  accentColor = 'primary', // primary, success, warning, danger, neutral
  color,
  subtitle,
  className 
}) => {
  
  const accentColors = {
    primary: 'bg-primary-50 text-primary-600',
    success: 'bg-success-50 text-success-600',
    warning: 'bg-warning-50 text-warning-600',
    danger: 'bg-danger-50 text-danger-600',
    neutral: 'bg-slate-50 text-slate-600',
    info: 'bg-blue-50 text-blue-600',
    blue: 'bg-blue-50 text-blue-600',
    purple: 'bg-purple-50 text-purple-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-red-50 text-red-600',
    teal: 'bg-teal-50 text-teal-600',
  };

  const effectiveColor = color || accentColor || 'primary';
  const iconBg = accentColors[effectiveColor] || accentColors.primary;

  return (
    <div className={classNames('bg-white rounded-lg border border-slate-200 shadow-sm p-6 hover:shadow-md transition-shadow', className)}>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-slate-500 truncate">{title}</p>
          <p className="mt-2 text-3xl font-semibold text-slate-900">{value}</p>
          {subtitle && <p className="mt-1 text-xs text-slate-400">{subtitle}</p>}
        </div>
        {Icon && (
          <div className={classNames('p-3 rounded-lg', iconBg)}>
            {renderIcon(Icon, "h-6 w-6")}
          </div>
        )}
      </div>
      
      {change !== undefined && (
        <div className="mt-4 flex items-center text-sm">
          {isPositiveChange ? (
            <FiTrendingUp className="h-4 w-4 mr-1 text-success-500" />
          ) : (
            <FiTrendingDown className="h-4 w-4 mr-1 text-danger-500" />
          )}
          <span className={classNames('font-medium', isPositiveChange ? 'text-success-600' : 'text-danger-600')}>
            {change}
          </span>
          <span className="ml-2 text-slate-500 text-xs">vs last period</span>
        </div>
      )}
    </div>
  );
};

export default StatsCard;
