import React, { forwardRef } from 'react';
import { classNames } from '../../utils/helpers';
import { FiLoader } from 'react-icons/fi';

const renderIcon = (icon, defaultClass) => {
  if (!icon) return null;
  if (React.isValidElement(icon)) {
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

const Button = forwardRef(({ 
  children, 
  variant = 'primary', 
  size = 'md', 
  isLoading = false, 
  loading,
  disabled = false, 
  fullWidth = false, 
  icon: Icon,
  className,
  ...props 
}, ref) => {
  const baseStyles = 'inline-flex items-center justify-center font-medium rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2';
  
  const variants = {
    primary: 'bg-primary-600 text-white hover:bg-primary-700 focus:ring-primary-500 shadow-sm border border-transparent',
    secondary: 'bg-white text-slate-700 hover:bg-slate-50 focus:ring-primary-500 border border-slate-300 shadow-sm',
    outline: 'bg-transparent text-primary-600 hover:bg-primary-50 focus:ring-primary-500 border border-primary-600',
    ghost: 'bg-transparent text-slate-600 hover:bg-slate-100 focus:ring-slate-500 border border-transparent',
    danger: 'bg-danger-600 text-white hover:bg-danger-700 focus:ring-danger-500 shadow-sm border border-transparent',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700 focus:ring-emerald-500 shadow-sm border border-transparent',
    warning: 'bg-amber-600 text-white hover:bg-amber-700 focus:ring-amber-500 shadow-sm border border-transparent',
  };

  const sizes = {
    sm: 'px-3 py-1.5 text-sm',
    md: 'px-4 py-2 text-sm',
    lg: 'px-6 py-3 text-base',
  };

  const isButtonLoading = Boolean(isLoading || loading);
  const isDisabled = disabled || isButtonLoading;

  return (
    <button
      ref={ref}
      disabled={isDisabled}
      className={classNames(
        baseStyles,
        variants[variant],
        sizes[size],
        fullWidth ? 'w-full' : '',
        isDisabled ? 'opacity-60 cursor-not-allowed' : '',
        className
      )}
      {...props}
    >
      {isButtonLoading && <FiLoader className="mr-2 animate-spin h-4 w-4" />}
      {!isButtonLoading && renderIcon(Icon, "mr-2 h-4 w-4")}
      {children}
    </button>
  );
});

Button.displayName = 'Button';
export default Button;
