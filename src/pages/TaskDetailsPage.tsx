import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useVideoUpload } from '../hooks/useVideoUpload';
import {
  ArrowLeft, Upload, Save, X, Plus, Trash2, Check, Clock, AlertCircle,
  Calendar, DollarSign, Users, FileText, Package, CheckSquare, Eye, Share2, Film, Loader
} from 'lucide-react';
import VideoFrameSelector from '../components/VideoFrameSelector';

interface TaskDetails {
  id: string;
  milestone_id: string;
  contract_id: string;
  title: string;
  description: string | null;
  status: 'pending' | 'evidence_submitted' | 'verified' | 'invoiced';
  priority: 'low' | 'medium' | 'high';
  due_date: string | null;
  budget_amount: number | null;
  deliverables: string | null;
  sop_protocol: string | null;
  checklist_items: ChecklistItem[];
  vendor_items: VendorItem[];
  assigned_contacts: AssignedContact[];
  declaration_accepted: boolean;
  declaration_text: string;
  assigned_to_email: string | null;
  created_at: string;
  updated_at: string;
}

interface ChecklistItem {
  id: string;
  label: string;
  is_completed: boolean;
  completed_at: string | null;
  deadline: string | null;
}

interface VendorItem {
  id: string;
  name: string;
  unit_cost: number;
  quantity: number;
  total: number;
  vendor_name: string;
  vendor_contact: string | null;
}

interface AssignedContact {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
}

interface TaskEvidence {
  id: string;
  file_url: string;
  file_name: string;
  file_type: 'image' | 'video' | 'document';
  evidence_title: string;
  evidence_description: string | null;
  uploaded_at: string;
  uploaded_by_email: string | null;
  shared_field_verification_id: string | null;
  thumbnail_url: string | null;
}

export default function TaskDetailsPage() {
  const { user } = useAuth();
  const { projectId, milestoneId, taskId } = useParams();
  const navigate = useNavigate();

  const [task, setTask] = useState<TaskDetails | null>(null);
  const [evidence, setEvidence] = useState<TaskEvidence[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form states
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState<Partial<TaskDetails>>({});
  const [newChecklistItem, setNewChecklistItem] = useState('');
  const [newVendorItem, setNewVendorItem] = useState<Partial<VendorItem>>({});
  const [newContact, setNewContact] = useState<Partial<AssignedContact>>({});

  // Evidence upload - using Media page's upload logic
  const [showEvidenceUpload, setShowEvidenceUpload] = useState(false);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [evidenceTitle, setEvidenceTitle] = useState('');
  const [evidenceDescription, setEvidenceDescription] = useState('');
  const [evidenceCategory, setEvidenceCategory] = useState('process');
  const [evidencePreview, setEvidencePreview] = useState<string>('');
  const [dragActive, setDragActive] = useState(false);
  const [selectedFrameDataUrl, setSelectedFrameDataUrl] = useState<string | null>(null);
  const [selectedFrameTimestamp, setSelectedFrameTimestamp] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isSavingContent, setIsSavingContent] = useState(false);

  // Video upload hook (from Media page)
  const {
    isUploading,
    isProcessing,
    isReady,
    progress,
    error: uploadError,
    playbackId,
    uploadId,
    uploadVideo,
    resetState,
  } = useVideoUpload();

  // Declaration
  const [showDeclaration, setShowDeclaration] = useState(false);
  const [acceptedDeclaration, setAcceptedDeclaration] = useState(false);

  const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo'];
  const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

  // Fetch task details
  useEffect(() => {
    if (taskId && milestoneId) {
      fetchTaskDetails();
      fetchTaskEvidence();
    }
  }, [taskId, milestoneId]);

  const fetchTaskDetails = async () => {
    try {
      setTask(null);
      setLoading(true);

      if (!taskId || !milestoneId) {
        setError('Task ID and Milestone ID are required');
        setLoading(false);
        return;
      }

      const { data, error: err } = await supabase
        .from('milestone_tasks')
        .select('*')
        .eq('id', taskId)
        .eq('milestone_id', milestoneId)
        .single();

      if (err) throw err;

      setTask(data as TaskDetails);
      setFormData(data);
      setError(null);
    } catch (err) {
      console.error('Error fetching task:', err);
      setError('Failed to load task details');
    } finally {
      setLoading(false);
    }
  };

  const fetchTaskEvidence = async () => {
    try {
      const { data, error: err } = await supabase
        .from('task_evidence')
        .select('*')
        .eq('milestone_task_id', taskId)
        .order('uploaded_at', { ascending: false });

      if (err) throw err;
      setEvidence(data as TaskEvidence[]);
    } catch (err) {
      console.error('Error fetching evidence:', err);
    }
  };

  const handleSaveTask = async () => {
    if (!taskId) return;

    try {
      setSaving(true);

      const updateData: any = {
        title: formData.title,
        description: formData.description,
        priority: formData.priority,
        due_date: formData.due_date,
        budget_amount: formData.budget_amount,
        deliverables: formData.deliverables,
        sop_protocol: formData.sop_protocol,
        checklist_items: formData.checklist_items,
        vendor_items: formData.vendor_items,
        assigned_contacts: formData.assigned_contacts,
        updated_at: new Date().toISOString(),
      };

      const { error: err } = await supabase
        .from('milestone_tasks')
        .update(updateData)
        .eq('id', taskId);

      if (err) throw err;

      setTask(prev => prev ? { ...prev, ...updateData } : null);
      setIsEditing(false);
      setError(null);
    } catch (err) {
      console.error('Error saving task:', err);
      setError('Failed to save task');
    } finally {
      setSaving(false);
    }
  };

  const isValidVideoFile = (file: File): boolean => {
    return ALLOWED_VIDEO_TYPES.includes(file.type) && file.size <= 500 * 1024 * 1024;
  };

  const isValidImageFile = (file: File): boolean => {
    return ALLOWED_IMAGE_TYPES.includes(file.type) && file.size <= 50 * 1024 * 1024;
  };

  const handleFileSelect = (file: File | null) => {
    if (!file) return;

    const isVideo = isValidVideoFile(file);
    const isImage = isValidImageFile(file);

    if (!isVideo && !isImage) {
      if (!ALLOWED_VIDEO_TYPES.includes(file.type) && !ALLOWED_IMAGE_TYPES.includes(file.type)) {
        setLocalError('File type not supported. Please upload video (MP4, WebM, MOV, AVI) or image (JPG, PNG, GIF, WebP).');
      } else {
        setLocalError('File must be smaller than 500MB (videos) or 50MB (images)');
      }
      return;
    }

    setEvidenceFile(file);
    setLocalError(null);

    if (isImage) {
      const reader = new FileReader();
      reader.onload = (evt) => setEvidencePreview(evt.target?.result as string);
      reader.readAsDataURL(file);
    } else {
      setEvidencePreview('');
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileSelect(file);
  };

  const handleDrag = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const file = e.dataTransfer.files?.[0];
    if (file) handleFileSelect(file);
  };

  const handleStartVideoUpload = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!evidenceTitle.trim()) {
      setLocalError('Evidence title is required');
      return;
    }

    if (!evidenceFile) {
      setLocalError('Please select a video file');
      return;
    }

    setLocalError(null);
    await uploadVideo(evidenceFile, user?.id || '');
  };

  const uploadCustomThumbnail = async (frameDataUrl: string): Promise<string> => {
    try {
      const response = await fetch(frameDataUrl);
      const blob = await response.blob();

      const timestamp = Date.now();
      const filename = `task-evidence/${user?.id}/${timestamp}-thumbnail.jpg`;

      const { data, error } = await supabase.storage
        .from('media_page_content')
        .upload(filename, blob, {
          contentType: 'image/jpeg',
          upsert: false,
        });

      if (error) throw error;

      const { data: publicUrlData } = supabase.storage
        .from('media_page_content')
        .getPublicUrl(filename);

      return publicUrlData.publicUrl;
    } catch (err) {
      throw new Error(`Failed to upload thumbnail: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  };

  const handleSaveVideoEvidence = async () => {
    if (!evidenceTitle || !playbackId || !task) {
      setLocalError('Missing required information');
      return;
    }

    setIsSavingContent(true);
    setLocalError(null);

    try {
      let thumbnailUrl = `https://image.mux.com/${playbackId}/thumbnail.jpg`;

      if (selectedFrameDataUrl) {
        thumbnailUrl = await uploadCustomThumbnail(selectedFrameDataUrl);
      }

      const { error } = await supabase.from('task_evidence').insert([
        {
          milestone_task_id: task.id,
          contract_id: task.contract_id,
          milestone_id: task.milestone_id,
          file_url: `https://stream.mux.com/${playbackId}.m3u8`,
          file_name: evidenceFile?.name || 'evidence-video',
          file_type: 'video',
          evidence_title: evidenceTitle.trim(),
          evidence_description: evidenceDescription.trim() || null,
          evidence_category: evidenceCategory,
          thumbnail_url: thumbnailUrl,
          uploaded_by_email: user?.email,
          uploaded_by_user_id: user?.id,
        },
      ]);

      if (error) throw error;

      setEvidenceTitle('');
      setEvidenceDescription('');
      setEvidenceCategory('process');
      setEvidenceFile(null);
      setSelectedFrameDataUrl(null);
      setSelectedFrameTimestamp(null);
      resetState();
      setShowEvidenceUpload(false);

      fetchTaskEvidence();
      fetchTaskDetails();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to save evidence');
    } finally {
      setIsSavingContent(false);
    }
  };

  const handleUploadStaticEvidence = async () => {
    if (!evidenceFile || !evidenceTitle || !task) return;

    try {
      setUploadingEvidence(true);

      const fileType = evidenceFile.type.startsWith('image/')
        ? 'image'
        : 'document';

      const uploadPath = `task-evidence/${task.milestone_id}/${task.id}/${Date.now()}`;
      
      const uploadFormData = new FormData();
      uploadFormData.append('file', evidenceFile);
      uploadFormData.append('filename', uploadPath + '/' + evidenceFile.name);
      uploadFormData.append('contentType', evidenceFile.type);

      const { data: uploadData, error: uploadError } = await supabase.functions.invoke(
        'upload-to-b2',
        { body: uploadFormData }
      );

      if (uploadError || !uploadData?.publicUrl) {
        throw new Error(uploadError?.message || 'Failed to upload file to B2');
      }

      const { error: err } = await supabase
        .from('task_evidence')
        .insert({
          milestone_task_id: task.id,
          contract_id: task.contract_id,
          milestone_id: task.milestone_id,
          file_url: uploadData.publicUrl,
          file_name: evidenceFile.name,
          file_type: fileType,
          file_size: evidenceFile.size,
          evidence_title: evidenceTitle,
          evidence_description: evidenceDescription,
          evidence_category: evidenceCategory,
          uploaded_by_email: user?.email,
          uploaded_by_user_id: user?.id,
        })
        .select();

      if (err) throw err;

      setEvidenceFile(null);
      setEvidenceTitle('');
      setEvidenceDescription('');
      setEvidenceCategory('process');
      setEvidencePreview('');
      setShowEvidenceUpload(false);

      fetchTaskEvidence();
      fetchTaskDetails();
    } catch (err) {
      console.error('Error uploading evidence:', err);
      setLocalError('Failed to upload evidence');
    } finally {
      setUploadingEvidence(false);
    }
  };

  const handleAddChecklistItem = () => {
    if (!newChecklistItem.trim() || !formData.checklist_items) return;

    const updatedChecklist = [
      ...formData.checklist_items,
      {
        id: Math.random().toString(36).substr(2, 9),
        label: newChecklistItem,
        is_completed: false,
        completed_at: null,
        deadline: null,
      },
    ];

    setFormData({ ...formData, checklist_items: updatedChecklist });
    setNewChecklistItem('');
  };

  const handleToggleChecklistItem = (itemId: string) => {
    if (!formData.checklist_items) return;

    const updated = formData.checklist_items.map(item =>
      item.id === itemId
        ? {
            ...item,
            is_completed: !item.is_completed,
            completed_at: !item.is_completed ? new Date().toISOString() : null,
          }
        : item
    );

    setFormData({ ...formData, checklist_items: updated });
  };

  const handleAddVendorItem = () => {
    if (!newVendorItem.name || !newVendorItem.unit_cost || !formData.vendor_items) return;

    const total = (newVendorItem.unit_cost || 0) * (newVendorItem.quantity || 1);
    const updatedVendors = [
      ...formData.vendor_items,
      {
        id: Math.random().toString(36).substr(2, 9),
        name: newVendorItem.name,
        unit_cost: newVendorItem.unit_cost,
        quantity: newVendorItem.quantity || 1,
        total,
        vendor_name: newVendorItem.vendor_name || '',
        vendor_contact: newVendorItem.vendor_contact || null,
      },
    ];

    setFormData({ ...formData, vendor_items: updatedVendors });
    setNewVendorItem({});
  };

  const handleAddContact = () => {
    if (!newContact.name || !newContact.email || !formData.assigned_contacts) return;

    const updatedContacts = [
      ...formData.assigned_contacts,
      {
        id: Math.random().toString(36).substr(2, 9),
        name: newContact.name,
        email: newContact.email,
        phone: newContact.phone || null,
        role: newContact.role || 'Executor',
      },
    ];

    setFormData({ ...formData, assigned_contacts: updatedContacts });
    setNewContact({});
  };

  const handleAcceptDeclaration = async () => {
    if (!taskId || !acceptedDeclaration) return;

    try {
      setSaving(true);

      const { error: err } = await supabase
        .from('milestone_tasks')
        .update({
          declaration_accepted: true,
          declaration_accepted_at: new Date().toISOString(),
          declaration_accepted_by_email: user?.email,
          updated_at: new Date().toISOString(),
        })
        .eq('id', taskId);

      if (err) throw err;

      setTask(prev => prev ? {
        ...prev,
        declaration_accepted: true,
        declaration_accepted_at: new Date().toISOString(),
        declaration_accepted_by_email: user?.email || '',
      } : null);

      setShowDeclaration(false);
      setAcceptedDeclaration(false);
    } catch (err) {
      console.error('Error accepting declaration:', err);
      setError('Failed to accept declaration');
    } finally {
      setSaving(false);
    }
  };

  const handleShareToMilestone = async (evidenceId: string) => {
    try {
      setSaving(true);

      const { data, error: err } = await supabase
        .rpc('share_task_evidence_to_milestone', {
          p_task_evidence_id: evidenceId,
          p_milestone_id: task?.milestone_id,
        });

      if (err) throw err;

      fetchTaskEvidence();
      setError(null);
    } catch (err) {
      console.error('Error sharing evidence:', err);
      setError('Failed to share evidence');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-slate-100 pt-16">
        <div className="sticky top-16 bg-white border-b border-slate-200 shadow-sm z-40">
          <div className="max-w-6xl mx-auto px-4 py-6">
            <div className="flex items-center justify-between gap-4">
              <button
                onClick={() => navigate(-1)}
                className="flex items-center gap-2 text-slate-600 hover:text-slate-900 flex-shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
                <span>Back</span>
              </button>

              <div className="text-center flex-1 min-w-0">
                <h1 className="text-2xl font-bold text-slate-900 break-words">Task Details</h1>
              </div>

              <div className="flex-shrink-0">
                <button className="px-4 py-2 bg-slate-200 text-slate-500 rounded-lg font-medium whitespace-nowrap" disabled>
                  Edit Task
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
          <div className="bg-white rounded-lg shadow-sm p-6">
            <div className="h-6 w-40 bg-slate-100 rounded mb-4" />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-4">
                <div className="h-40 bg-slate-50 rounded-lg border border-slate-200" />
                <div className="h-56 bg-slate-50 rounded-lg border border-slate-200" />
              </div>
              <div className="space-y-4">
                <div className="h-32 bg-slate-50 rounded-lg border border-slate-200" />
                <div className="h-32 bg-slate-50 rounded-lg border border-slate-200" />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!task) {
    return null;
  }

  const completedChecklistCount = (formData.checklist_items || []).filter(item => item.is_completed).length;
  const totalChecklistCount = (formData.checklist_items || []).length;
  const vendorTotal = (formData.vendor_items || []).reduce((sum, item) => sum + item.total, 0);
  const isVideo = evidenceFile && ALLOWED_VIDEO_TYPES.includes(evidenceFile.type);

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-slate-100 pt-16">
      {/* Header */}
      <div className="sticky top-16 bg-white border-b border-slate-200 shadow-sm z-40">
        <div className="max-w-6xl mx-auto px-4 py-6">
          <div className="flex items-center justify-between gap-4">
            <button
              onClick={() => navigate(-1)}
              className="flex items-center gap-2 text-slate-600 hover:text-slate-900 flex-shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
              <span>Back</span>
            </button>

            <div className="text-center flex-1 min-w-0">
              <h1 className="text-2xl font-bold text-slate-900 break-words">{task.title}</h1>
              <div className="flex items-center justify-center gap-2 mt-3 flex-wrap">
                <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-sm font-medium whitespace-nowrap">
                  {task.status.replace('_', ' ')}
                </span>
                <span className="px-3 py-1 bg-yellow-100 text-yellow-700 rounded-full text-sm font-medium whitespace-nowrap">
                  {task.priority}
                </span>
              </div>
            </div>

            <div className="flex-shrink-0">
              {!isEditing ? (
                <button
                  onClick={() => setIsEditing(true)}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition font-medium whitespace-nowrap"
                >
                  Edit Task
                </button>
              ) : (
                <button
                  onClick={handleSaveTask}
                  disabled={saving}
                  className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition disabled:opacity-50 font-medium whitespace-nowrap"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-6xl mx-auto px-4 py-8">
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-red-800 font-medium">Error</p>
              <p className="text-red-700 text-sm">{error}</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-6">
            {/* Task Overview */}
            <div className="bg-white rounded-lg shadow-sm p-6">
              <h2 className="text-lg font-bold text-slate-900 mb-4">Task Overview</h2>

              {isEditing ? (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Title
                    </label>
                    <input
                      type="text"
                      value={formData.title || ''}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Description
                    </label>
                    <textarea
                      value={formData.description || ''}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 h-24"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Priority
                      </label>
                      <select
                        value={formData.priority || 'medium'}
                        onChange={(e) => setFormData({ ...formData, priority: e.target.value as any })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Due Date
                      </label>
                      <input
                        type="datetime-local"
                        value={formData.due_date ? formData.due_date.slice(0, 16) : ''}
                        onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Budget Amount
                      </label>
                      <input
                        type="number"
                        value={formData.budget_amount || ''}
                        onChange={(e) => setFormData({ ...formData, budget_amount: parseFloat(e.target.value) })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Deliverables
                    </label>
                    <textarea
                      value={formData.deliverables || ''}
                      onChange={(e) => setFormData({ ...formData, deliverables: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 h-20"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      SOPs / Protocol
                    </label>
                    <textarea
                      value={formData.sop_protocol || ''}
                      onChange={(e) => setFormData({ ...formData, sop_protocol: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 h-24"
                      placeholder="Standard Operating Procedures or Protocol to be observed during execution"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {task.description && (
                    <div>
                      <p className="text-sm text-slate-600 mb-1">Description</p>
                      <p className="text-slate-900">{task.description}</p>
                    </div>
                  )}

                  {task.deliverables && (
                    <div>
                      <p className="text-sm text-slate-600 mb-1">Deliverables</p>
                      <p className="text-slate-900 whitespace-pre-wrap">{task.deliverables}</p>
                    </div>
                  )}

                  {task.sop_protocol && (
                    <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                      <h3 className="font-semibold text-blue-900 mb-2">SOPs / Protocol</h3>
                      <p className="text-blue-800 whitespace-pre-wrap text-sm">{task.sop_protocol}</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Checklist */}
            <div className="bg-white rounded-lg shadow-sm p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <CheckSquare className="w-5 h-5 text-blue-600" />
                  Checklist ({completedChecklistCount}/{totalChecklistCount})
                </h2>
              </div>

              <div className="space-y-2 mb-4">
                {(formData.checklist_items || []).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg hover:bg-slate-100 transition"
                  >
                    <button
                      onClick={() => handleToggleChecklistItem(item.id)}
                      className={`flex-shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center transition ${
                        item.is_completed
                          ? 'bg-green-500 border-green-500'
                          : 'border-slate-300 hover:border-slate-400'
                      }`}
                    >
                      {item.is_completed && <Check className="w-3 h-3 text-white" />}
                    </button>
                    <span className={item.is_completed ? 'line-through text-slate-500' : 'text-slate-900'}>
                      {item.label}
                    </span>
                    {item.deadline && (
                      <span className="text-xs text-slate-500 ml-auto">
                        {new Date(item.deadline).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              {isEditing && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newChecklistItem}
                    onChange={(e) => setNewChecklistItem(e.target.value)}
                    placeholder="Add checklist item..."
                    className="flex-1 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                  <button
                    onClick={handleAddChecklistItem}
                    className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition flex items-center gap-1"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Assigned Contacts */}
            <div className="bg-white rounded-lg shadow-sm p-6">
              <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
                <Users className="w-5 h-5 text-blue-600" />
                Assigned Contacts
              </h2>

              <div className="space-y-2 mb-4">
                {(formData.assigned_contacts || []).map((contact) => (
                  <div key={contact.id} className="p-3 bg-slate-50 rounded-lg">
                    <div className="font-medium text-slate-900">{contact.name}</div>
                    <div className="text-sm text-slate-600">{contact.email}</div>
                    {contact.phone && <div className="text-sm text-slate-600">{contact.phone}</div>}
                    <div className="text-xs text-slate-500 mt-1">{contact.role}</div>
                  </div>
                ))}
              </div>

              {isEditing && (
                <div className="p-4 bg-slate-50 rounded-lg space-y-3">
                  <input
                    type="text"
                    value={newContact.name || ''}
                    onChange={(e) => setNewContact({ ...newContact, name: e.target.value })}
                    placeholder="Full Name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                  <input
                    type="email"
                    value={newContact.email || ''}
                    onChange={(e) => setNewContact({ ...newContact, email: e.target.value })}
                    placeholder="Email Address"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                  <input
                    type="tel"
                    value={newContact.phone || ''}
                    onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })}
                    placeholder="Phone (optional)"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                  <select
                    value={newContact.role || 'Executor'}
                    onChange={(e) => setNewContact({ ...newContact, role: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  >
                    <option value="Executor">Executor</option>
                    <option value="Supervisor">Supervisor</option>
                    <option value="Inspector">Inspector</option>
                    <option value="Other">Other</option>
                  </select>
                  <button
                    onClick={handleAddContact}
                    className="w-full px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition flex items-center justify-center gap-1"
                  >
                    <Plus className="w-4 h-4" />
                    Add Contact
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Key Metrics */}
            <div className="bg-white rounded-lg shadow-sm p-6">
              <h3 className="font-bold text-slate-900 mb-4">Key Information</h3>

              <div className="space-y-4">
                {task.budget_amount && (
                  <div className="flex items-start gap-3">
                    <DollarSign className="w-5 h-5 text-green-600 mt-1 flex-shrink-0" />
                    <div>
                      <p className="text-xs text-slate-600">Task Budget</p>
                      <p className="font-semibold text-slate-900">{task.budget_amount.toLocaleString()}</p>
                    </div>
                  </div>
                )}

                {task.due_date && (
                  <div className="flex items-start gap-3">
                    <Calendar className="w-5 h-5 text-blue-600 mt-1 flex-shrink-0" />
                    <div>
                      <p className="text-xs text-slate-600">Due Date</p>
                      <p className="font-semibold text-slate-900">
                        {new Date(task.due_date).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                )}

                {vendorTotal > 0 && (
                  <div className="flex items-start gap-3">
                    <Package className="w-5 h-5 text-orange-600 mt-1 flex-shrink-0" />
                    <div>
                      <p className="text-xs text-slate-600">Vendor Total</p>
                      <p className="font-semibold text-slate-900">{vendorTotal.toLocaleString()}</p>
                    </div>
                  </div>
                )}

                <div className="flex items-start gap-3">
                  <FileText className="w-5 h-5 text-slate-600 mt-1 flex-shrink-0" />
                  <div>
                    <p className="text-xs text-slate-600">Evidence Uploaded</p>
                    <p className="font-semibold text-slate-900">{evidence.length}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Declaration */}
            {!task.declaration_accepted ? (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-6">
                <h3 className="font-bold text-amber-900 mb-3">Declaration Required</h3>
                <p className="text-sm text-amber-800 mb-4">{task.declaration_text}</p>

                {!showDeclaration ? (
                  <button
                    onClick={() => setShowDeclaration(true)}
                    className="w-full px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition"
                  >
                    Review & Accept
                  </button>
                ) : (
                  <div className="space-y-3">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptedDeclaration}
                        onChange={(e) => setAcceptedDeclaration(e.target.checked)}
                        className="mt-1 w-4 h-4"
                      />
                      <span className="text-xs text-amber-800">
                        I declare that the above statement is true and accurate. I accept full responsibility and liability for the work completed.
                      </span>
                    </label>
                    <div className="flex gap-2">
                      <button
                        onClick={handleAcceptDeclaration}
                        disabled={!acceptedDeclaration || saving}
                        className="flex-1 px-3 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition disabled:opacity-50"
                      >
                        {saving ? 'Accepting...' : 'Accept'}
                      </button>
                      <button
                        onClick={() => setShowDeclaration(false)}
                        className="flex-1 px-3 py-2 bg-slate-200 text-slate-700 rounded-lg hover:bg-slate-300 transition"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-green-50 border border-green-200 rounded-lg p-6">
                <h3 className="font-bold text-green-900 mb-2">Declaration Accepted</h3>
                <p className="text-xs text-green-700">
                  Accepted on {new Date(task.declaration_accepted_at || '').toLocaleDateString()}
                </p>
                <p className="text-xs text-green-700">by {task.declaration_accepted_by_email}</p>
              </div>
            )}

            {/* Vendor Items */}
            {(formData.vendor_items || []).length > 0 && (
              <div className="bg-white rounded-lg shadow-sm p-6">
                <h3 className="font-bold text-slate-900 mb-4">Vendor Items</h3>
                <div className="space-y-2">
                  {(formData.vendor_items || []).map((item) => (
                    <div key={item.id} className="flex justify-between items-center p-2 bg-slate-50 rounded">
                      <div>
                        <p className="text-sm font-medium text-slate-900">{item.name}</p>
                        <p className="text-xs text-slate-600">
                          {item.quantity} × {item.unit_cost.toLocaleString()}
                        </p>
                      </div>
                      <p className="font-semibold text-slate-900">{item.total.toLocaleString()}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isEditing && (
              <div className="bg-white rounded-lg shadow-sm p-6">
                <h3 className="font-bold text-slate-900 mb-4">Add Vendor Item</h3>
                <div className="space-y-3">
                  <input
                    type="text"
                    value={newVendorItem.name || ''}
                    onChange={(e) => setNewVendorItem({ ...newVendorItem, name: e.target.value })}
                    placeholder="Item Name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                  <input
                    type="number"
                    value={newVendorItem.unit_cost || ''}
                    onChange={(e) => setNewVendorItem({ ...newVendorItem, unit_cost: parseFloat(e.target.value) })}
                    placeholder="Unit Cost"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                  <input
                    type="number"
                    value={newVendorItem.quantity || 1}
                    onChange={(e) => setNewVendorItem({ ...newVendorItem, quantity: parseInt(e.target.value) })}
                    placeholder="Quantity"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                  <input
                    type="text"
                    value={newVendorItem.vendor_name || ''}
                    onChange={(e) => setNewVendorItem({ ...newVendorItem, vendor_name: e.target.value })}
                    placeholder="Vendor Name (optional)"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                  <button
                    onClick={handleAddVendorItem}
                    className="w-full px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition flex items-center justify-center gap-1"
                  >
                    <Plus className="w-4 h-4" />
                    Add Item
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Evidence Section */}
        <div className="mt-8 bg-white rounded-lg shadow-sm p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Upload className="w-5 h-5 text-blue-600" />
              Evidence & Proof of Work
            </h2>
            <button
              onClick={() => setShowEvidenceUpload(!showEvidenceUpload)}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition flex items-center gap-2"
            >
              <Upload className="w-4 h-4" />
              Upload Evidence
            </button>
          </div>

          {showEvidenceUpload && (
            <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg space-y-3">
              <input
                type="text"
                value={evidenceTitle}
                onChange={(e) => setEvidenceTitle(e.target.value)}
                placeholder="Evidence Title *"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />

              <textarea
                value={evidenceDescription}
                onChange={(e) => setEvidenceDescription(e.target.value)}
                placeholder="Description (optional)"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 h-20"
              />

              <select
                value={evidenceCategory}
                onChange={(e) => setEvidenceCategory(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="process">Process</option>
                <option value="safety">Safety</option>
                <option value="measurement">Measurement</option>
                <option value="specification">Specification</option>
                <option value="other">Other</option>
              </select>

              {/* Video upload mode - using Media page logic */}
              {isVideo && evidenceFile && !isReady ? (
                <>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Upload Status
                    </label>
                    <div className={`w-full px-4 py-8 border-2 border-dashed rounded-lg transition flex flex-col items-center justify-center gap-2 ${
                      isUploading || isProcessing ? 'opacity-50 cursor-not-allowed' : ''
                    } ${
                      dragActive
                        ? 'border-blue-500 bg-blue-50'
                        : 'border-slate-300 hover:border-blue-500 hover:bg-blue-50'
                    }`}>
                      {isUploading || isProcessing ? (
                        <>
                          <Loader className="w-6 h-6 text-blue-600 animate-spin" />
                          <span className="font-medium text-slate-600">
                            {isUploading ? 'Uploading...' : 'Processing video...'}
                          </span>
                          <span className="text-sm text-slate-500">{Math.round(progress)}%</span>
                        </>
                      ) : (
                        <>
                          <Film className="w-6 h-6 text-slate-600" />
                          <span className="font-medium text-slate-600">{evidenceFile.name}</span>
                          <span className="text-sm text-slate-500">{(evidenceFile.size / 1024 / 1024).toFixed(2)} MB</span>
                        </>
                      )}
                    </div>
                  </div>

                  {evidenceFile && (
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                      <VideoFrameSelector
                        videoFile={evidenceFile}
                        onFrameSelect={(frameDataUrl, timestamp) => {
                          setSelectedFrameDataUrl(frameDataUrl);
                          setSelectedFrameTimestamp(timestamp);
                        }}
                        selectedTimestamp={selectedFrameTimestamp ?? undefined}
                      />
                    </div>
                  )}

                  {isReady && selectedFrameDataUrl && (
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                      <p className="text-sm font-medium text-slate-700 mb-3">Your Selected Thumbnail</p>
                      <img
                        src={selectedFrameDataUrl}
                        alt="Selected thumbnail"
                        className="w-full h-auto rounded-lg border border-slate-200 object-cover"
                        style={{ maxHeight: '200px' }}
                      />
                    </div>
                  )}

                  <div className="flex gap-2">
                    {!isReady ? (
                      <>
                        <button
                          onClick={handleStartVideoUpload}
                          disabled={isUploading || isProcessing || !evidenceFile || !evidenceTitle.trim()}
                          className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                          {isUploading || isProcessing ? (
                            <>
                              <Loader className="w-4 h-4 animate-spin" />
                              {isUploading ? 'Uploading...' : 'Processing...'}
                            </>
                          ) : (
                            <>
                              <Upload className="w-4 h-4" />
                              Upload & Process
                            </>
                          )}
                        </button>
                        <button
                          onClick={() => {
                            setShowEvidenceUpload(false);
                            setEvidenceFile(null);
                            setEvidenceTitle('');
                            setEvidenceDescription('');
                            resetState();
                          }}
                          className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg hover:bg-slate-300 transition"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={handleSaveVideoEvidence}
                          disabled={isSavingContent}
                          className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                          {isSavingContent ? (
                            <>
                              <Loader className="w-4 h-4 animate-spin" />
                              Saving...
                            </>
                          ) : (
                            <>
                              <Check className="w-4 h-4" />
                              Save & Publish
                            </>
                          )}
                        </button>
                        <button
                          onClick={() => {
                            setShowEvidenceUpload(false);
                            setEvidenceFile(null);
                            setEvidenceTitle('');
                            setEvidenceDescription('');
                            resetState();
                          }}
                          className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg hover:bg-slate-300 transition"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div
                    onDragEnter={handleDrag}
                    onDragLeave={handleDrag}
                    onDragOver={handleDrag}
                    onDrop={handleDrop}
                    className={`border-2 border-dashed border-slate-300 rounded-lg p-4 text-center cursor-pointer hover:border-slate-400 transition`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      onChange={handleInputChange}
                      className="hidden"
                      id="evidence-file"
                      accept="image/*,video/*,.pdf,.doc,.docx"
                    />
                    <label htmlFor="evidence-file" className="cursor-pointer block">
                      {evidenceFile ? (
                        <div>
                          <p className="text-sm font-medium text-slate-900">{evidenceFile.name}</p>
                          {evidencePreview && (
                            <img src={evidencePreview} alt="Preview" className="mt-2 h-32 mx-auto rounded" />
                          )}
                        </div>
                      ) : (
                        <div className="text-slate-600">
                          <Upload className="w-8 h-8 mx-auto mb-2 opacity-50" />
                          <p className="text-sm">Click to upload or drag and drop</p>
                          <p className="text-xs text-slate-500">Image, video, or document</p>
                        </div>
                      )}
                    </label>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={handleUploadStaticEvidence}
                      disabled={!evidenceFile || !evidenceTitle || uploadingEvidence || isVideo}
                      className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition disabled:opacity-50"
                    >
                      {uploadingEvidence ? 'Uploading...' : 'Upload'}
                    </button>
                    <button
                      onClick={() => {
                        setShowEvidenceUpload(false);
                        setEvidenceFile(null);
                        setEvidenceTitle('');
                        setEvidenceDescription('');
                      }}
                      className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg hover:bg-slate-300 transition"
                    >
                      Cancel
                    </button>
                  </div>

                  {(localError || uploadError) && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
                      <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                      <p className="text-sm text-red-700">{localError || uploadError}</p>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Evidence Gallery */}
          {evidence.length === 0 ? (
            <div className="text-center py-8 text-slate-500">
              <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>No evidence uploaded yet</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {evidence.map((item) => (
                <div key={item.id} className="border border-slate-200 rounded-lg overflow-hidden hover:shadow-md transition">
                  {item.file_type === 'image' && (
                    <img src={item.file_url} alt={item.evidence_title} className="w-full h-40 object-cover" />
                  )}

                  {item.file_type === 'video' && item.thumbnail_url && (
                    <div className="relative w-full h-40 bg-black">
                      <img src={item.thumbnail_url} alt={item.evidence_title} className="w-full h-full object-cover" />
                      <Play className="absolute inset-0 m-auto w-12 h-12 text-white opacity-70" />
                    </div>
                  )}

                  {item.file_type === 'video' && !item.thumbnail_url && (
                    <video src={item.file_url} className="w-full h-40 object-cover bg-black" controls></video>
                  )}

                  {item.file_type === 'document' && (
                    <div className="w-full h-40 bg-slate-100 flex items-center justify-center">
                      <div className="text-center">
                        <FileText className="w-12 h-12 text-slate-400 mx-auto mb-2" />
                        <p className="text-xs text-slate-600 font-medium truncate px-2">{item.file_name}</p>
                      </div>
                    </div>
                  )}

                  <div className="p-4">
                    <h4 className="font-medium text-slate-900">{item.evidence_title}</h4>
                    {item.evidence_description && (
                      <p className="text-sm text-slate-600 mt-1">{item.evidence_description}</p>
                    )}
                    <p className="text-xs text-slate-500 mt-2">
                      {new Date(item.uploaded_at).toLocaleDateString()}
                    </p>

                    {item.file_type !== 'image' && (
                      <a
                        href={item.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-block text-xs text-blue-600 hover:text-blue-700 font-medium"
                      >
                        Download {item.file_type === 'document' ? 'Document' : 'Video'} →
                      </a>
                    )}

                    {!item.shared_field_verification_id && (
                      <button
                        onClick={() => handleShareToMilestone(item.id)}
                        disabled={saving}
                        className="mt-3 w-full px-3 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 transition disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        <Share2 className="w-4 h-4" />
                        Share to Contracts
                      </button>
                    )}

                    {item.shared_field_verification_id && (
                      <div className="mt-3 p-2 bg-green-50 border border-green-200 rounded text-center">
                        <p className="text-xs text-green-700 font-medium">✓ Shared to Contracts</p>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
