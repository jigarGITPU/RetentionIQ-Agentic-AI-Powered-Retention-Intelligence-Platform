import React, { isValidElement } from 'react';
import { classNames } from '../../utils/helpers';
import { FiInbox } from 'react-icons/fi';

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

const EmptyState = ({ 
  icon: Icon = FiInbox, 
  title, 
  description, 
  action, 
  className 
}) => {
  return (
    <div className={classNames('text-center py-12 px-4', className)}>
      {renderIcon(Icon, "mx-auto h-12 w-12 text-slate-300 mb-4")}
      <h3 className="text-lg font-medium text-slate-900">{title}</h3>
      {description && (
        <p className="mt-2 text-sm text-slate-500 max-w-sm mx-auto">
          {description}
        </p>
      )}
      {action && (
        <div className="mt-6">
          {action}
        </div>
      )}
    </div>
  );
};

export default EmptyState;
