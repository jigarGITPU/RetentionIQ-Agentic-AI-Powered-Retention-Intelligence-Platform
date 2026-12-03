import React, { useState, useEffect } from 'react';
import {
  FiSliders, FiInfo, FiAlertTriangle, FiTrendingDown, FiTrendingUp, FiPlay
} from 'react-icons/fi';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import { useToast } from '../../context/ToastContext';
import { datasetService } from '../../services/datasetService';
import { retentionService } from '../../services/retentionService';

const RISK_BADGE = {
  critical: 'danger', high: 'warning', medium: 'warning', low: 'success'
};

const WhatIfAnalysisPage = () => {
  const { addToast } = useToast();

  const [datasets, setDatasets] = useState([]);
  const [selectedDataset, setSelectedDataset] = useState('');
  const [entityId, setEntityId] = useState('');
  const [modifications, setModifications] = useState([{ key: 'Contract', value: 'Two year' }]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [entityLoading, setEntityLoading] = useState(false);
  const [currentEntity, setCurrentEntity] = useState(null);

  useEffect(() => {
    loadDatasets();
  }, []);

  const loadDatasets = async () => {
    try {
      const res = await datasetService.getDatasets();
      const list = res.data?.data || res.data || [];
      setDatasets(list);
      if (list.length > 0 && !selectedDataset) {
        const firstId = list[0].id || list[0]._id;
        setSelectedDataset(firstId);
      }
    } catch {
      addToast('Failed to load datasets', 'error');
    }
  };

  const loadEntityInfo = async () => {
    if (!selectedDataset || !entityId.trim()) return;
    setEntityLoading(true);
    try {
      const res = await retentionService.getEntityDetail(selectedDataset, entityId.trim());
      setCurrentEntity(res.data?.data?.recommendation || null);
    } catch (err) {
      setCurrentEntity(null);
      if (err.response?.status !== 404) {
        addToast('Failed to load entity profile', 'error');
      } else {
        addToast('Entity not found. Try running the Retention Engine first on this dataset.', 'warning');
      }
    } finally {
      setEntityLoading(false);
    }
  };

  const addModification = () => {
    setModifications(prev => [...prev, { key: '', value: '' }]);
  };

  const updateMod = (index, field, value) => {
    setModifications(prev => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const removeMod = (index) => {
    setModifications(prev => prev.filter((_, i) => i !== index));
  };

  const handleRunAnalysis = async () => {
    if (!selectedDataset || !entityId.trim()) {
      addToast('Dataset and Entity ID are required', 'error');
      return;
    }
    const mods = {};
    const validMods = modifications.filter(m => m.key.trim() && m.value.trim() !== '');
    if (validMods.length === 0) {
      addToast('Add at least one attribute modification to simulate', 'error');
      return;
    }
    validMods.forEach(m => {
      const num = parseFloat(m.value);
      mods[m.key.trim()] = isNaN(num) ? m.value.trim() : num;
    });

    setLoading(true);
    setResult(null);
    try {
      const res = await retentionService.runWhatIf({
        datasetId: selectedDataset,
        entityId: entityId.trim(),
        modifications: mods
      });
      setResult(res.data?.data || null);
    } catch (err) {
      addToast(err.response?.data?.message || 'What-If analysis failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const riskChange = result ? result.scenario.riskChange : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">What-If Retention Analysis</h1>
        <p className="text-slate-500 mt-1">
          Simulate how changing customer contract terms or employee conditions impacts estimated retention risk.
        </p>
      </div>

      {/* Transparent Disclaimer */}
      <Card className="border-amber-200 bg-amber-50">
        <div className="flex items-start gap-3">
          <FiInfo className="h-5 w-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-amber-800">Model-Estimated Scenario Simulation</p>
            <p className="text-xs text-amber-700 mt-1">
              This simulator approximates the potential risk impact by modifying key risk indicators.
              It is designed for scenario planning and discussion — not as a guaranteed causal inference.
            </p>
          </div>
        </div>
      </Card>

      {/* Entity Selection */}
      <Card>
        <h3 className="font-semibold text-slate-800 mb-4">Select Target Entity</h3>
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="w-full sm:w-80">
            <select
              className="form-select block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
              value={selectedDataset}
              onChange={(e) => { setSelectedDataset(e.target.value); setCurrentEntity(null); setResult(null); }}
            >
              <option value="">Select a dataset</option>
              {datasets.map(d => (
                <option key={d.id || d._id} value={d.id || d._id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div className="w-full sm:w-64">
            <input
              type="text"
              placeholder="Entity ID (e.g., 1, 2, 3)"
              className="block w-full rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
              value={entityId}
              onChange={(e) => setEntityId(e.target.value)}
            />
          </div>
          <Button
            variant="outline"
            onClick={loadEntityInfo}
            disabled={!selectedDataset || !entityId || entityLoading}
          >
            {entityLoading ? 'Loading Profile...' : 'Load Profile'}
          </Button>
        </div>

        {/* Current entity info */}
        {currentEntity && (
          <div className="mt-4 flex flex-wrap items-center gap-6 p-4 bg-slate-50 rounded-lg border border-slate-200">
            <div>
              <span className="text-xs text-slate-500 uppercase font-medium">Current Risk Score</span>
              <div className="text-2xl font-bold text-slate-900">{Math.round(currentEntity.riskScore || 0)}/100</div>
            </div>
            <div>
              <span className="text-xs text-slate-500 uppercase font-medium">Risk Tier</span>
              <div className="mt-1">
                <Badge variant={RISK_BADGE[currentEntity.riskTier] || 'neutral'}>{currentEntity.riskTier}</Badge>
              </div>
            </div>
            <div>
              <span className="text-xs text-slate-500 uppercase font-medium">Priority</span>
              <div className="text-sm font-semibold capitalize mt-1 text-slate-700">{currentEntity.priorityTier}</div>
            </div>
            {currentEntity.riskFactors?.length > 0 && (
              <div className="flex-1 min-w-[200px]">
                <span className="text-xs text-slate-500 uppercase font-medium">Detected Risk Drivers</span>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {currentEntity.riskFactors.map((f, i) => (
                    <span key={i} className="text-xs bg-red-50 text-red-700 border border-red-200 rounded px-2 py-0.5">{f}</span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Modifications */}
      {currentEntity && (
        <Card>
          <h3 className="font-semibold text-slate-800 mb-2 flex items-center gap-2">
            <FiSliders className="h-5 w-5 text-primary-500" />
            Scenario Modifications
          </h3>
          <p className="text-sm text-slate-500 mb-4">
            Specify attributes to adjust and observe the estimated effect on retention vulnerability.
          </p>
          <div className="space-y-3">
            {modifications.map((mod, i) => (
              <div key={i} className="flex gap-3 items-center">
                <input
                  type="text"
                  placeholder="Attribute name (e.g. Contract, MonthlyCharges, OverTime)"
                  className="flex-1 rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
                  value={mod.key}
                  onChange={(e) => updateMod(i, 'key', e.target.value)}
                />
                <span className="text-slate-400 font-bold">→</span>
                <input
                  type="text"
                  placeholder="Target value (e.g. Two year, 50, No)"
                  className="flex-1 rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm px-3 py-2 border"
                  value={mod.value}
                  onChange={(e) => updateMod(i, 'value', e.target.value)}
                />
                {modifications.length > 1 && (
                  <button
                    onClick={() => removeMod(i)}
                    className="text-slate-400 hover:text-red-500 text-lg px-2"
                  >×</button>
                )}
              </div>
            ))}
          </div>
          <div className="flex gap-3 mt-4">
            <Button variant="outline" size="sm" onClick={addModification}>+ Add Attribute</Button>
            <Button icon={FiPlay} onClick={handleRunAnalysis} disabled={loading}>
              {loading ? 'Simulating...' : 'Run Simulation'}
            </Button>
          </div>
        </Card>
      )}

      {/* Results */}
      {loading ? (
        <Card className="p-12 flex justify-center">
          <LoadingSpinner size="lg" text="Simulating scenario impact..." />
        </Card>
      ) : result ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Original */}
            <Card className="border-slate-200">
              <h4 className="font-semibold text-slate-700 mb-4">Baseline State</h4>
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <FiAlertTriangle className="text-orange-500 h-6 w-6" />
                  <div>
                    <p className="text-2xl font-bold text-slate-900">{Math.round(result.original.riskScore)}</p>
                    <p className="text-xs text-slate-500">Risk Score</p>
                  </div>
                  <Badge variant={RISK_BADGE[result.original.riskTier] || 'neutral'}>
                    {result.original.riskTier}
                  </Badge>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-1 font-medium uppercase">Active Risk Factors</p>
                  <ul className="space-y-1">
                    {result.original.riskFactors?.map((f, i) => (
                      <li key={i} className="text-sm text-slate-600 flex items-start gap-1.5">
                        <span className="text-red-500 mt-1">•</span>{f}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>

            {/* Scenario */}
            <Card className={`border-2 ${riskChange < 0 ? 'border-green-300 bg-green-50/40' : riskChange > 0 ? 'border-red-300 bg-red-50/40' : 'border-slate-200'}`}>
              <h4 className="font-semibold text-slate-700 mb-4">Simulated State</h4>
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  {riskChange < 0 ? (
                    <FiTrendingDown className="text-green-500 h-6 w-6" />
                  ) : riskChange > 0 ? (
                    <FiTrendingUp className="text-red-500 h-6 w-6" />
                  ) : (
                    <FiAlertTriangle className="text-slate-400 h-6 w-6" />
                  )}
                  <div>
                    <p className="text-2xl font-bold text-slate-900">{Math.round(result.scenario.riskScore)}</p>
                    <p className="text-xs text-slate-500">Estimated Risk Score</p>
                  </div>
                  <Badge variant={RISK_BADGE[result.scenario.riskTier] || 'neutral'}>
                    {result.scenario.riskTier}
                  </Badge>
                  <span className={`text-sm font-bold ${riskChange < 0 ? 'text-green-600' : riskChange > 0 ? 'text-red-600' : 'text-slate-500'}`}>
                    {riskChange > 0 ? '+' : ''}{riskChange} pts
                  </span>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-1 font-medium uppercase">Estimated Risk Factors</p>
                  {result.scenario.riskFactors?.length > 0 ? (
                    <ul className="space-y-1">
                      {result.scenario.riskFactors.map((f, i) => (
                        <li key={i} className="text-sm text-slate-600 flex items-start gap-1.5">
                          <span className="text-orange-500 mt-1">•</span>{f}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-green-600 font-medium">All identified risk drivers resolved in this scenario.</p>
                  )}
                </div>
                {result.scenario.primaryRecommendation && (
                  <div className="bg-white border border-slate-200 rounded p-3 mt-2">
                    <p className="text-xs text-slate-500 uppercase font-medium mb-1">Updated Recommendation</p>
                    <p className="text-sm font-medium text-slate-800">{result.scenario.primaryRecommendation.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{result.scenario.primaryRecommendation.suggestedAction}</p>
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* Modifications applied */}
          <Card title="Applied Scenario Modifications">
            <div className="flex flex-wrap gap-2">
              {Object.entries(result.scenario.modifications).map(([k, v]) => (
                <span key={k} className="text-sm bg-primary-50 text-primary-700 border border-primary-200 rounded px-3 py-1">
                  <strong>{k}</strong> → {String(v)}
                </span>
              ))}
            </div>
            <p className="text-xs text-slate-400 mt-3">{result.disclaimer}</p>
          </Card>
        </div>
      ) : !currentEntity ? (
        <EmptyState
          title="What-If Simulator Ready"
          description="Select a dataset and enter an entity ID (e.g. 1) to load its profile and simulate retention interventions."
          icon={FiSliders}
        />
      ) : null}
    </div>
  );
};

export default WhatIfAnalysisPage;
