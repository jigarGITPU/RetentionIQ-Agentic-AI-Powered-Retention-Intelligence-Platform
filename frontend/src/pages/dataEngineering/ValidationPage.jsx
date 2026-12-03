import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Card from '../../components/common/Card'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import EmptyState from '../../components/common/EmptyState'
import StatsCard from '../../components/common/StatsCard'
import { validationService } from '../../services/validationService'
import { datasetService } from '../../services/datasetService'
import { useToast } from '../../context/ToastContext'
import { FiAlertCircle, FiCheckCircle, FiDownload, FiInfo, FiPlay, FiXCircle } from 'react-icons/fi'
import { getStatusColor } from '../../utils/helpers'

const ValidationPage = () => {
  const [searchParams] = useSearchParams()
  const queryDatasetId = searchParams.get('datasetId')
  const [datasets, setDatasets] = useState([])
  const [selectedDatasetId, setSelectedDatasetId] = useState('')
  const [report, setReport] = useState(null)
  const [isLoading, setIsLoading] = useState(false)
  const { addToast } = useToast()

  useEffect(() => {
    const initialize = async () => {
      try {
        const response = await datasetService.getDatasets()
        setDatasets(response.data || [])
        if (response.data?.length) {
          const match = queryDatasetId && response.data.find(d => (d.id || d._id) === queryDatasetId)
          const datasetId = match ? (match.id || match._id) : (response.data[0].id || response.data[0]._id)
          setSelectedDatasetId(datasetId)
          await fetchReport(datasetId)
        }
      } catch {
        addToast('Failed to load datasets', 'error')
      }
    }
    initialize()
  }, [addToast])

  const fetchReport = async (datasetId) => {
    if (!datasetId) return
    setIsLoading(true)
    setReport(null)
    try {
      const response = await validationService.getReport(datasetId)
      setReport(response.data)
    } catch {
      setReport(null)
    } finally {
      setIsLoading(false)
    }
  }

  const handleRunValidation = async () => {
    if (!selectedDatasetId) return
    setIsLoading(true)
    try {
      const response = await validationService.runValidation(selectedDatasetId)
      setReport(response.data)
      addToast('Validation completed', 'success')
    } catch (error) {
      addToast(error.response?.data?.message || 'Failed to run validation', 'error')
    } finally {
      setIsLoading(false)
    }
  }

  const downloadReport = () => {
    if (!report) return
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
    const url = window.URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `validation_report_${report.datasetId}.json`
    anchor.click()
    window.URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dataset Validation</h1>
          <p className="text-slate-500 mt-1">Run validation rules against your dataset.</p>
        </div>
      </div>

      <Card className="flex items-center space-x-4 p-4">
        <select
          className="form-select block w-full max-w-md rounded-md border-slate-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
          value={selectedDatasetId}
          onChange={(event) => {
            const datasetId = event.target.value
            setSelectedDatasetId(datasetId)
            fetchReport(datasetId)
          }}
        >
          <option value="">Select a dataset</option>
          {datasets.map((dataset) => (
            <option key={dataset.id} value={dataset.id}>{dataset.name}</option>
          ))}
        </select>
        <Button onClick={handleRunValidation} disabled={!selectedDatasetId || isLoading} icon={FiPlay}>
          Run Validation
        </Button>
      </Card>

      {isLoading ? (
        <Card className="p-12 flex justify-center">
          <LoadingSpinner size="lg" text="Processing validation..." />
        </Card>
      ) : report ? (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-semibold">Validation Report</h2>
            <div className="flex items-center gap-4">
              <Badge size="lg" variant={getStatusColor(report.status)} className="text-lg px-4 py-1">
                {String(report.status || '').toUpperCase()}
              </Badge>
              <Button variant="outline" onClick={downloadReport} icon={FiDownload}>Download JSON</Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatsCard title="Total Rules" value={report.summary?.totalRules || 0} icon={FiInfo} accentColor="neutral" />
            <StatsCard title="Passed" value={report.summary?.passed || 0} icon={FiCheckCircle} accentColor="success" />
            <StatsCard title="Warnings" value={report.summary?.warnings || 0} icon={FiAlertCircle} accentColor="warning" />
            <StatsCard title="Failed" value={report.summary?.failed || 0} icon={FiXCircle} accentColor="danger" />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <Card title="Passed Rules">
              {report.passedRules?.length ? (
                <ul className="space-y-2 text-sm text-slate-600">
                  {report.passedRules.map((item, index) => <li key={index}>• {item}</li>)}
                </ul>
              ) : <p className="text-sm text-slate-500">No passed rules recorded.</p>}
            </Card>
            <Card title="Warnings">
              {report.warnings?.length ? (
                <ul className="space-y-2 text-sm text-slate-600">
                  {report.warnings.map((item, index) => <li key={index}>• {item}</li>)}
                </ul>
              ) : <p className="text-sm text-slate-500">No warnings recorded.</p>}
            </Card>
            <Card title="Errors">
              {report.errors?.length ? (
                <ul className="space-y-2 text-sm text-slate-600">
                  {report.errors.map((item, index) => <li key={index}>• {item}</li>)}
                </ul>
              ) : <p className="text-sm text-slate-500">No validation errors recorded.</p>}
            </Card>
          </div>

          <Card title="Validation Rules Execution" padding="p-0">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Rule Name</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Status</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Message</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Recommendation</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Time (ms)</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-slate-200">
                  {report.rules?.map((rule, index) => (
                    <tr key={index} className="hover:bg-slate-50">
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900">{rule.ruleName}</td>
                      <td className="px-6 py-4 whitespace-nowrap"><Badge variant={getStatusColor(rule.status)}>{rule.status}</Badge></td>
                      <td className="px-6 py-4 text-sm text-slate-500">{rule.message}</td>
                      <td className="px-6 py-4 text-sm text-slate-500">{rule.recommendation || '—'}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">{rule.executionTimeMs || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="p-4 border-t border-slate-200 bg-slate-50 text-sm text-slate-500">
              Total Execution Time: {report.summary?.totalExecutionTimeMs || 0} ms
            </div>
          </Card>

          <Card title="Recommendations">
            {report.recommendations?.length ? (
              <ul className="space-y-2 text-sm text-slate-600">
                {report.recommendations.map((item, index) => <li key={index}>• {item}</li>)}
              </ul>
            ) : <p className="text-sm text-slate-500">No recommendations provided.</p>}
          </Card>
        </div>
      ) : (
        <EmptyState title="No Validation Report" description="Run validation to analyze this dataset." icon={FiCheckCircle} />
      )}
    </div>
  )
}

export default ValidationPage
