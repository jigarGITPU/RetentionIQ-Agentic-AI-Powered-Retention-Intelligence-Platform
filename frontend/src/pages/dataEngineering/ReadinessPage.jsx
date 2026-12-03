import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Card from '../../components/common/Card'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import EmptyState from '../../components/common/EmptyState'
import BarChartComponent from '../../components/charts/BarChartComponent'
import { readinessService } from '../../services/readinessService'
import { datasetService } from '../../services/datasetService'
import { useToast } from '../../context/ToastContext'
import { CHART_COLORS } from '../../utils/constants'
import { FiActivity, FiPlay } from 'react-icons/fi'

const gradeVariant = (grade) => {
  if (grade === 'Excellent' || grade === 'Good') return 'success'
  if (grade === 'Average') return 'warning'
  return 'danger'
}

const ReadinessPage = () => {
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
  }, [addToast, queryDatasetId])

  const fetchReport = async (datasetId) => {
    if (!datasetId) return
    setIsLoading(true)
    setReport(null)
    try {
      const response = await readinessService.getReport(datasetId)
      setReport(response.data)
    } catch {
      setReport(null)
    } finally {
      setIsLoading(false)
    }
  }

  const handleGenerate = async () => {
    if (!selectedDatasetId) return
    setIsLoading(true)
    try {
      const response = await readinessService.runReadiness(selectedDatasetId)
      setReport(response.data)
      addToast('Readiness analysis completed', 'success')
    } catch (error) {
      addToast(error.response?.data?.message || 'Failed to generate analysis', 'error')
    } finally {
      setIsLoading(false)
    }
  }

  const chartData = Object.entries(report?.scores || {}).map(([name, score]) => ({ name, score }))

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Data Readiness Analysis</h1>
          <p className="text-slate-500 mt-1">Evaluate if your dataset is ready for machine learning.</p>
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
        <Button onClick={handleGenerate} disabled={!selectedDatasetId || isLoading} icon={FiPlay}>
          Analyze Readiness
        </Button>
      </Card>

      {isLoading ? (
        <Card className="p-12 flex justify-center"><LoadingSpinner size="lg" text="Analyzing readiness..." /></Card>
      ) : report ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="flex flex-col items-center justify-center p-8">
              <div className="text-6xl font-bold text-primary-600 mb-4">{Math.round(report.overallScore || 0)}%</div>
              <div className="text-xl font-medium text-slate-700">Overall Readiness Score</div>
              <div className="mt-4 flex gap-4">
                <Badge size="lg" variant={gradeVariant(report.grade)} className="text-xl px-4 py-2">{report.grade}</Badge>
                {report.qualityBadge ? (
                  <Badge size="lg" variant="primary" className="text-xl px-4 py-2">{report.qualityBadge}</Badge>
                ) : null}
              </div>
            </Card>

            <Card title="Dimension Scores">
              <div className="pt-4">
                <BarChartComponent
                  data={chartData}
                  xAxisKey="name"
                  bars={[{ key: 'score', name: 'Score', color: CHART_COLORS.primary }]}
                />
              </div>
            </Card>
          </div>

          <Card title="Detailed Dimension Scores">
            <div className="space-y-4">
              {chartData.map((item) => (
                <div key={item.name}>
                  <div className="flex justify-between text-sm mb-1 capitalize">
                    <span className="font-medium">{item.name}</span>
                    <span className="text-slate-500">{Math.round(item.score)}%</span>
                  </div>
                  <div className="w-full bg-slate-200 rounded-full h-2">
                    <div className="bg-primary-500 h-2 rounded-full transition-all" style={{ width: `${item.score}%` }}></div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Recommendations for Improvement" padding="p-0">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Priority</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Area</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Description</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-slate-200">
                  {report.recommendations?.map((item, index) => (
                    <tr key={index} className="hover:bg-slate-50">
                      <td className="px-6 py-4 text-sm font-medium text-slate-900 capitalize">{item.priority}</td>
                      <td className="px-6 py-4 text-sm text-slate-500">{item.area}</td>
                      <td className="px-6 py-4 text-sm text-slate-500">{item.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title="Improvement Suggestions">
            {report.improvementSuggestions?.length ? (
              <ul className="space-y-2 text-sm text-slate-600">
                {report.improvementSuggestions.map((item, index) => <li key={index}>• {item}</li>)}
              </ul>
            ) : <p className="text-sm text-slate-500">No improvement suggestions available.</p>}
          </Card>
        </div>
      ) : (
        <EmptyState title="No Readiness Analysis" description="Run analysis to see dataset readiness." icon={FiActivity} />
      )}
    </div>
  )
}

export default ReadinessPage
