import React from 'react';
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  Legend
} from 'recharts';
import { CHART_COLORS } from '../../utils/constants';

const defaultColors = [
  CHART_COLORS?.primary || '#6366f1',
  CHART_COLORS?.secondary || '#06b6d4',
  CHART_COLORS?.success || '#10b981',
  CHART_COLORS?.warning || '#f59e0b',
  CHART_COLORS?.danger || '#ef4444',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6'
];

const PieChartComponent = ({
  data = [],
  dataKey = 'value',
  nameKey = 'name',
  height = 300,
  colors = defaultColors,
  donut = true,
  centerLabel
}) => {
  const chartData = Array.isArray(data) ? data : [];

  if (chartData.length === 0) {
    return (
      <div style={{ height: height, width: '100%' }} className="flex items-center justify-center text-slate-400 text-sm">
        No data available to display
      </div>
    );
  }

  return (
    <div style={{ height: height, width: '100%', position: 'relative' }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={chartData}
            innerRadius={donut ? '60%' : 0}
            outerRadius="80%"
            paddingAngle={donut ? 5 : 0}
            dataKey={dataKey}
            nameKey={nameKey}
            stroke="none"
          >
            {chartData.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={colors[index % colors.length]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
          />
          <Legend iconType="circle" verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: '12px' }} />
        </PieChart>
      </ResponsiveContainer>
      
      {donut && centerLabel && (
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none pb-8">
          <span className="text-2xl font-semibold text-slate-900">{centerLabel.value}</span>
          <span className="text-xs text-slate-500">{centerLabel.text}</span>
        </div>
      )}
    </div>
  );
};

export default PieChartComponent;
