import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play, CheckCircle, Heart, Share2, Filter, Search, Eye, Trash2, Loader } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreloadedData } from '../context/DataPreloadContext';
import { supabase } from '../lib/supabase';
import { isUserAdmin } from '../lib/adminUtils';
import { useMediaPageLike, useMediaPageFollow } from '../hooks/useMediaPageInteraction';
import { useContentDeletion } from '../hooks/useContentDeletion';
import { trackVideoView } from '../hooks/useVideoViewTracking';
import { updateDurationInDatabase } from '../lib/updateDurationInDatabase';
import { useDragReorder } from '../hooks/useDragReorder';
import DeleteFromDestinationModal from '../components/DeleteFromDestinationModal';
import VideoPlaybackModal from '../components/VideoPlaybackModal';
import VideoUploadWithMuxForTasks from '../components/VideoUploadWithMuxForTasks';

interface TaskItem {
  id: string;
  user_id: string;
  title: string;
  creator: string;
  description?: string;
  thumbnail_url: string;
  content_url: string;
  like_count: number;
  views_count?: number;
  duration?: string;
  category?: string;
  is_premium: boolean;
  type: string;
  created_at: string;
  display_order?: number;
}

const categories = {
  tasks: ['all', 'action-items', 'learning-resources', 'tutorials', 'references', 'case-studies', 'best-practices']
};

const tabs = [
  { id: 'tasks', label: 'Tasks', icon: <CheckCircle className="w-5 h-5" /> }
];

export default function Tasks() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const preloadedData = usePreloadedData();

  // Initialize with preloaded data if available
  const [taskItems, setTaskItems] = useState<TaskItem[]>([]);

  const [userLikes, setUserLikes] = useState<Set<string>>(new Set());
  const [userFollows, setUserFollows] = useState<Set<string>>(new Set());
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; taskId: string; title: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [playingTask, setPlayingTask] = useState<TaskItem | null>(null);
  const [isPlayerOpen, setIsPlayerOpen] = useState(false);
  const [isAdmin] = useState(user?.email ? isUserAdmin(user.email) : false);
  const contentRefMap = useRef<Map<string, HTMLDivElement>>(new Map());

  const { toggleLike } = useMediaPageLike();
  const { toggleFollow } = useMediaPageFollow();
  const { deleteFromDestination } = useContentDeletion();
  const { draggedItem, handleDragStart, handleDragOver, handleDrop, handleDragEnd, saveOrderToDatabase } = useDragReorder();
  const [isSavingOrder, setIsSavingOrder] = useState(false);

  useEffect(() => {
    // Fetch fresh content in background to keep data updated
    fetchTasks();
    if (user) fetchUserInteractions();
  }, [user]);

  useEffect(() => {
    if (user) {
      const unsubscribe = subscribeToRealTimeUpdates();
      return () => {
        if (unsubscribe) unsubscribe();
      };
    }
  }, [user]);

  const fetchTasks = async () => {
    try {
      const { data, error } = await supabase.rpc('get_content_by_destination', {
        destination: 'tasks'
      });

      if (error) {
        console.error('Error fetching tasks:', error);
        return;
      }

      if (data) {
        // Prefetch all thumbnail URLs to prevent image flicker when updating state
        const prefetchPromises = data.map(
          (item) =>
            new Promise<void>((resolve) => {
              const img = new Image();
              img.onload = () => resolve();
              img.onerror = () => resolve();
              img.src = item.thumbnail_url;
            })
        );
        await Promise.all(prefetchPromises);

        setTaskItems(data);
        try {
          localStorage.setItem('tasks_content_thumbnails', JSON.stringify(data));
        } catch (e) {
          // localStorage might be full, ignore
        }
        sessionStorage.setItem('tasks_content_cache', JSON.stringify(data));

        // Auto-update durations for videos with "0:00" in background (non-blocking)
        data.forEach((item) => {
          if ((item.duration === '0:00' || !item.duration) && item.type === 'task-video') {
            updateDurationInDatabase(item.id, item.content_url)
              .then((newDuration) => {
                if (newDuration) {
                  setTaskItems((prev) =>
                    prev.map((i) => (i.id === item.id ? { ...i, duration: newDuration } : i))
                  );
                }
              })
              .catch((err) => {
                console.error(`Failed to auto-update duration for ${item.id}:`, err);
              });
          }
        });
      }
    } catch (err) {
      console.error('Error:', err);
    }
  };

  const fetchUserInteractions = async () => {
    if (!user) return;

    try {
      const { data: likes } = await supabase
        .from('media_page_likes')
        .select('content_id')
        .eq('user_id', user.id);

      if (likes) {
        setUserLikes(new Set(likes.map((l: any) => l.content_id)));
      }

      const { data: follows } = await supabase
        .from('media_page_follows')
        .select('creator_name')
        .eq('follower_id', user.id);

      if (follows) {
        setUserFollows(new Set(follows.map((f: any) => f.creator_name)));
      }
    } catch (err) {
      console.error('Error fetching interactions:', err);
    }
  };

  const subscribeToRealTimeUpdates = () => {
    const contentChannel = supabase
      .channel('public:media_page_content')
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'media_page_content',
        },
        (payload: any) => {
          setTaskItems((prev) =>
            prev.map((item) =>
              item.id === payload.new.id
                ? {
                    ...item,
                    like_count: payload.new.like_count,
                  }
                : item
            )
          );
        }
      )
      .subscribe();

    const likesChannel = supabase
      .channel('public:media_page_likes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'media_page_likes',
        },
        () => {
          if (user) {
            fetchUserInteractions();
          }
        }
      )
      .subscribe();

    return () => {
      contentChannel.unsubscribe();
      likesChannel.unsubscribe();
    };
  };

  const handleToggleLike = useCallback(
    async (taskId: string) => {
      if (!user) {
        navigate('/signin');
        return;
      }

      const isCurrentlyLiked = userLikes.has(taskId);
      const previousLikes = userLikes;
      const previousItems = taskItems;

      setUserLikes((prev) => {
        const next = new Set(prev);
        if (isCurrentlyLiked) {
          next.delete(taskId);
        } else {
          next.add(taskId);
        }
        return next;
      });

      setTaskItems((prev) =>
        prev.map((item) =>
          item.id === taskId
            ? { ...item, like_count: isCurrentlyLiked ? item.like_count - 1 : item.like_count + 1 }
            : item
        )
      );

      const result = await toggleLike(taskId, isCurrentlyLiked, user.id);

      if (!result.success) {
        setUserLikes(previousLikes);
        setTaskItems(previousItems);
      }
    },
    [user, userLikes, taskItems, toggleLike, navigate]
  );

  const handleToggleFollow = useCallback(
    async (creatorName: string) => {
      if (!user) {
        navigate('/signin');
        return;
      }

      const isCurrentlyFollowing = userFollows.has(creatorName);
      const previousFollows = userFollows;

      setUserFollows((prev) => {
        const next = new Set(prev);
        if (isCurrentlyFollowing) {
          next.delete(creatorName);
        } else {
          next.add(creatorName);
        }
        return next;
      });

      const result = await toggleFollow(creatorName, isCurrentlyFollowing, user.id);

      if (!result.success) {
        setUserFollows(previousFollows);
      }
    },
    [user, userFollows, toggleFollow, navigate]
  );

  const handleDeleteClick = (taskId: string, taskTitle: string) => {
    setDeleteModal({ isOpen: true, taskId, title: taskTitle });
  };

  const handleDeleteConfirm = async () => {
    if (!deleteModal) return;

    setIsDeleting(true);
    const result = await deleteFromDestination(deleteModal.taskId, 'tasks');

    if (result.success) {
      setTaskItems((prev) => prev.filter((item) => item.id !== deleteModal.taskId));
      setDeleteModal(null);
    } else {
      console.error('Failed to delete from Tasks:', result.error);
    }

    setIsDeleting(false);
  };

  const handleDeleteCancel = () => {
    setDeleteModal(null);
  };

  const handlePlayClick = (item: TaskItem) => {
    setPlayingTask(item);
    setIsPlayerOpen(true);
    trackVideoView(item.id);
  };

  const handleClosePlayer = () => {
    setIsPlayerOpen(false);
    setPlayingTask(null);
  };

  const handleVideoUploadSuccess = () => {
    // Refresh tasks when new video is uploaded
    fetchTasks();
  };

  const handleDropTask = useCallback(
    async (dropIndex: number) => {
      if (!draggedItem) return;

      const dragIndex = draggedItem.index;
      if (dragIndex === dropIndex) return;

      // Work with FULL taskItems array for reordering
      const allItems = [...taskItems];
      const draggedItemData = allItems[dragIndex];

      if (!draggedItemData) return;

      // Remove from original position
      const [movedItem] = allItems.splice(dragIndex, 1);

      // Insert at new position
      allItems.splice(dropIndex, 0, movedItem);

      // Update display_order for ALL items - starting from 1, not 0
      const updatedItems = allItems.map((item, index) => ({
        ...item,
        display_order: index + 1,
      }));

      setIsSavingOrder(true);
      const result = await saveOrderToDatabase('media_page_content', updatedItems);

      if (result.success) {
        setTaskItems(updatedItems);
        // Clear cache so fresh data is fetched on page reload
        sessionStorage.removeItem('tasks_content_cache');
      } else {
        alert('Failed to save new order. Please try again.');
      }

      setIsSavingOrder(false);
    },
    [draggedItem, taskItems, saveOrderToDatabase]
  );

  const filteredTasks = taskItems
    .sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
    .filter((item) => {
      const categoryMatches =
        selectedCategory === 'all' ||
        item.type === selectedCategory ||
        item.category === selectedCategory;

      const matchesSearch = item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            item.creator.toLowerCase().includes(searchQuery.toLowerCase());

      return categoryMatches && matchesSearch;
    });

  return (
    <div className="min-h-screen pt-20 pb-12 px-4 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-4xl font-playfair font-bold text-white mb-2">Tasks</h1>
          <p className="text-gray-300">Upload and manage your task videos with built-in video processing</p>
        </div>

        {/* Search and Filters */}
        <div className="flex flex-col gap-4 mb-8 md:flex-row md:items-center md:gap-6">
          {/* Search bar */}
          <div className="relative flex-1 min-w-0 md:flex-1 md:min-w-0">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
            <input
              type="text"
              placeholder="Search tasks..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-3 bg-slate-800 rounded-xl border border-slate-700 text-white placeholder-gray-400 focus:ring-2 focus:ring-rose-400 focus:border-transparent transition-all"
            />
          </div>

          {/* Filter */}
          <div className="flex items-center gap-4 flex-1 md:flex-initial md:ml-auto">
            <div className="flex items-center space-x-2">
              <Filter className="text-gray-400 w-5 h-5" />
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="px-4 py-3 bg-slate-800 rounded-xl border border-slate-700 text-white focus:ring-2 focus:ring-rose-400 focus:border-transparent transition-all"
              >
                {categories.tasks.map((category) => (
                  <option key={category} value={category} className="bg-slate-700">
                    {category.charAt(0).toUpperCase() + category.slice(1).replace('-', ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center space-x-2 text-gray-400">
              <span className="text-sm whitespace-nowrap">{filteredTasks.length} results</span>
            </div>
          </div>
        </div>

        {/* Task Grid */}
        {filteredTasks.length > 0 ? (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filteredTasks.map((item) => (
              <div
                key={item.id}
                ref={(el) => {
                  if (el) contentRefMap.current.set(item.id, el);
                }}
                draggable={isAdmin}
                onDragStart={(e) => {
                  if (isAdmin) {
                    const fullArrayIndex = taskItems.findIndex(i => i.id === item.id);
                    handleDragStart(e, item.id, fullArrayIndex);
                  }
                }}
                onDragOver={(e) => {
                  if (isAdmin) {
                    handleDragOver(e);
                  }
                }}
                onDrop={(e) => {
                  if (isAdmin) {
                    const fullArrayIndex = taskItems.findIndex(i => i.id === item.id);
                    handleDropTask(fullArrayIndex);
                  }
                }}
                onDragEnd={handleDragEnd}
                className={`bg-slate-800 rounded-lg overflow-hidden hover:bg-slate-700 transition-all duration-300 group ${
                  isAdmin ? 'cursor-move' : ''
                } ${
                  draggedItem?.id === item.id && isAdmin
                    ? 'opacity-50 ring-2 ring-blue-400'
                    : ''
                }`}
              >
                {/* Thumbnail */}
                <div className="relative aspect-video bg-gray-800">
                  <img
                    src={item.thumbnail_url}
                    alt={item.title}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />

                  {/* Overlay */}
                  <button
                    onClick={() => handlePlayClick(item)}
                    className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer hover:bg-black/60"
                  >
                    <Play className="w-12 h-12 text-white" />
                  </button>

                  {/* Duration */}
                  {item.duration && (
                    <div className="absolute bottom-2 right-2 px-2 py-1 bg-black/70 text-white text-xs rounded">
                      {item.duration}
                    </div>
                  )}
                </div>

                {/* Task Info */}
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h3 className="text-white font-semibold line-clamp-2 flex-1">{item.title}</h3>
                  </div>
                  <p className="text-gray-400 text-sm mb-3">{item.creator}</p>

                  {/* Stats */}
                  <div className="flex items-center justify-between text-sm text-gray-400 mb-4">
                    {item.views_count !== undefined && (
                      <div className="flex items-center space-x-1">
                        <Eye className="w-4 h-4" />
                        <span>{item.views_count.toLocaleString()}</span>
                      </div>
                    )}
                    <div className="flex items-center space-x-1">
                      <Heart className="w-4 h-4" />
                      <span>{item.like_count.toLocaleString()}</span>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex space-x-2">
                    <button
                      onClick={() => handleToggleFollow(item.creator)}
                      className="flex-1 py-2 bg-gradient-to-r from-rose-500 to-purple-600 text-white rounded-lg hover:shadow-lg transition-all text-sm font-medium"
                    >
                      {userFollows.has(item.creator) ? 'Following' : 'Follow'}
                    </button>
                    <button
                      onClick={() => handleToggleLike(item.id)}
                      className={`p-2 rounded-lg transition-colors ${
                        userLikes.has(item.id)
                          ? 'bg-rose-500/20 text-rose-400'
                          : 'bg-slate-700 text-gray-400 hover:text-white'
                      }`}
                    >
                      <Heart className="w-4 h-4" fill={userLikes.has(item.id) ? 'currentColor' : 'none'} />
                    </button>
                    <button className="p-2 bg-slate-700 text-gray-400 hover:text-white rounded-lg transition-colors">
                      <Share2 className="w-4 h-4" />
                    </button>
                    {user?.id === item.user_id && (
                      <button
                        onClick={() => handleDeleteClick(item.id, item.title)}
                        className="p-2 glass-effect text-gray-400 hover:text-red-400 rounded-lg transition-colors"
                        title="Delete from Tasks"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-12">
            <div className="text-gray-400 mb-4">
              <CheckCircle className="w-16 h-16 mx-auto mb-4" />
            </div>
            <h3 className="text-xl font-semibold text-white mb-2">No tasks available</h3>
            <p className="text-gray-400">Start by uploading your first task video!</p>
          </div>
        )}
      </div>

      {deleteModal && (
        <DeleteFromDestinationModal
          isOpen={deleteModal.isOpen}
          destination="tasks"
          contentTitle={deleteModal.title}
          onConfirm={handleDeleteConfirm}
          onCancel={handleDeleteCancel}
          isLoading={isDeleting}
        />
      )}

      {playingTask && (
        <VideoPlaybackModal
          isOpen={isPlayerOpen}
          content={playingTask}
          isLiked={userLikes.has(playingTask.id)}
          onClose={handleClosePlayer}
          onLikeToggle={handleToggleLike}
          onFollowToggle={handleToggleFollow}
          isFollowing={userFollows.has(playingTask.creator)}
        />
      )}

      {user && (
        <VideoUploadWithMuxForTasks
          userId={user.id}
          userName={user.name}
          onSuccess={handleVideoUploadSuccess}
        />
      )}
    </div>
  );
}
