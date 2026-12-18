import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import Footer from '../../components/Footer';
import { Alert, Button, Input, Spinner } from 'reactstrap';
import { apiFeed } from '../../services/api';
import '../../styles/ReelsSearch.css';
import { useExpireToken } from "../../hooks/expireToken";
import { getInitialsImage } from "../../ultils/initialsImage";
import { getVerifyToken } from "../../ultils/verifyToken";
import { Link, useLocation, useHistory } from 'react-router-dom';
import { AiFillHeart } from "react-icons/ai";
import { FaCommentDots, FaPlay, FaTimes, FaImage } from "react-icons/fa";
import { BiRepost } from "react-icons/bi";
import { BsArrowLeft } from "react-icons/bs";
import { RiVerifiedBadgeFill } from "react-icons/ri";
import { SiSimpleanalytics } from "react-icons/si";
import { useCountViews } from "../../hooks/useCountViews";

// Formata contagem de views igual ao Instagram:
// 999            -> "999"
// 1.000          -> "1K"
// 25.700         -> "25.7K"
// 213.000        -> "213K"
// 999.400        -> "999K"
// 999.500        -> "1M"    (evita "1000K")
// 1.100.000      -> "1.1M"
// 25.700.000     -> "25.7M"
// 213.000.000    -> "213M"
// 999.500.000    -> "1B"    (evita "1000M")
// 1.234.567.890  -> "1.2B"
// 25.700.000.000 -> "25.7B"
const formatViews = (value) => {
    const n = Number(value) || 0;
    if (!isFinite(n) || n <= 0) return '0';
    if (n < 1000) return String(Math.floor(n));

    // < 100 → 1 casa decimal (25.7K); >= 100 → inteiro (213K)
    const formatUnit = (val, suffix) => {
        if (val < 100) {
            return `${(Math.round(val * 10) / 10).toString().replace(/\.0$/, '')}${suffix}`;
        }
        return `${Math.round(val)}${suffix}`;
    };

    if (n < 1000000) {
        const k = n / 1000;
        if (k < 999.5) return formatUnit(k, 'K');
    }

    if (n < 1000000000) {
        const m = n / 1000000;
        if (m < 999.5) return formatUnit(m, 'M');
    }

    const b = n / 1000000000;
    return formatUnit(b, 'B');
};

export default function ReelsSearchPage() {
    useExpireToken();
    const location = useLocation();
    const history = useHistory();

    const initialPosts = location.state?.initialPosts || [];
    const startIndex = location.state?.startIndex || 0;

    const [reelsPosts, setReelsPosts] = useState(initialPosts);
    const [error, setError] = useState('');
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(true);
    const [loading, setLoading] = useState(false);

    const [likingPosts, setLikingPosts] = useState({});
    const [commentingPosts, setCommentingPosts] = useState({});
    const [expandedComments, setExpandedComments] = useState({});
    const [commentsData, setCommentsData] = useState({});
    const [commentTexts, setCommentTexts] = useState({});
    const [commentsLoading, setCommentsLoading] = useState({});
    const [repostingPosts, setRepostingPosts] = useState({});

    // Mídia nos comentários (mesma lógica do Feed)
    const [commentMediaFiles, setCommentMediaFiles] = useState({});
    const [commentMediaPreviews, setCommentMediaPreviews] = useState({});
    const [modalImage, setModalImage] = useState(null);
    const commentFileInputRefs = useRef({});

    const [followStatuses, setFollowStatuses] = useState({});
    const [checkingFollowStatuses, setCheckingFollowStatuses] = useState({});
    const [followLoadingStates, setFollowLoadingStates] = useState({});

    const [pausedStates, setPausedStates] = useState({});
    const [mutedStates, setMutedStates] = useState({});

    const videoRefs = useRef({});
    const reelItemRefs = useRef({});
    const containerRef = useRef(null);
    const isMountedRef = useRef(true);
    const reelsObserver = useRef();

    const hasInitialScrolled = useRef(false);
    const [isReady, setIsReady] = useState(startIndex === 0);

    const commentsLoadingRef = useRef({});
    const commentsDataRef = useRef({});
    const commentSentinelRefs = useRef({});

    // refs dos <p> de descrição (para medir se está truncado)
    const descriptionRefs = useRef({});

    const userId = parseInt(localStorage.getItem('user_id'));
    const token = localStorage.getItem('login_token');

    // ===== Back: goBack() reuses the /search history entry (no reload) =====
    const handleGoBack = useCallback(() => {
        if (window.history.length > 1) {
            history.goBack();
        } else {
            history.push('/search');
        }
    }, [history]);

    const isValidPhoto = useCallback((photo) => {
        return photo && photo.trim() !== '' && photo !== 'null' && photo !== 'undefined';
    }, []);

    useEffect(() => {
        commentsDataRef.current = commentsData;
    }, [commentsData]);

    // ============================================================
    // NOVO: Incrementa count_views localmente (otimista) quando uma view é enfileirada
    // ============================================================
    const handleViewCounted = useCallback((postId) => {
        setReelsPosts(prev =>
            prev.map(post =>
                String(post.post_id) === String(postId)
                    ? { ...post, count_views: (post.count_views || 0) + 1 }
                    : post
            )
        );
    }, []);

    const { observePost } = useCountViews({
        userId,
        token,
        onViewCounted: handleViewCounted
    });

    // ======================== DESCRIÇÃO "SEE MORE" ========================
    const [expandedDescriptions, setExpandedDescriptions] = useState({});
    const [truncatedDescriptions, setTruncatedDescriptions] = useState({});

    // proporção real de cada mídia { post_id: largura/altura } e tamanho da janela
    const [mediaRatios, setMediaRatios] = useState({});
    const [winSize, setWinSize] = useState({ w: window.innerWidth, h: window.innerHeight });

    useEffect(() => {
        const onResize = () => setWinSize({ w: window.innerWidth, h: window.innerHeight });
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);

    const saveMediaRatio = useCallback((postId, width, height) => {
        if (!width || !height) return;
        const ratio = width / height;
        setMediaRatios(prev => (prev[postId] === ratio ? prev : { ...prev, [postId]: ratio }));
    }, []);

    const getSideSpace = (postId) => {
        const ratio = mediaRatios[postId];
        if (!ratio || winSize.w <= 768) return null;

        const renderedWidth = Math.min(winSize.w, winSize.h * ratio);
        const sideSpace = (winSize.w - renderedWidth) / 2;
        return sideSpace < 200 ? null : sideSpace;
    };

    const isWideOverMedia = (postId) => {
        return !!mediaRatios[postId] && winSize.w > 768 && getSideSpace(postId) === null;
    };

    const getInfoStyle = (postId) => {
        const sideSpace = getSideSpace(postId);
        if (sideSpace !== null) {
            return { right: 'auto', width: Math.floor(sideSpace - 16 - 12) };
        }
        if (isWideOverMedia(postId)) {
            return { right: 'auto', width: Math.min(420, Math.floor(winSize.w * 0.4)) };
        }
        return undefined;
    };

    const [descBottom, setDescBottom] = useState(null);

    useEffect(() => {
        const openId = Object.keys(expandedDescriptions).find(id => expandedDescriptions[id]);
        if (!openId) return;

        const raf = requestAnimationFrame(() => {
            const item = reelItemRefs.current[openId];
            if (!item) return;

            const probe = document.elementFromPoint(window.innerWidth / 2, window.innerHeight - 2);
            if (!probe || probe.closest('.reel-item') || probe.closest('.reel-description-overlay')) {
                setDescBottom(null);
                return;
            }

            let footerTop = null;
            let node = probe;
            while (node && node !== document.body) {
                const r = node.getBoundingClientRect();
                if (r.width >= window.innerWidth * 0.95 && r.height <= 160 && r.bottom >= window.innerHeight - 4) {
                    footerTop = r.top;
                }
                node = node.parentElement;
            }

            if (footerTop === null) {
                setDescBottom(null);
                return;
            }

            const itemBottom = item.getBoundingClientRect().bottom;
            setDescBottom(Math.max(0, Math.round(itemBottom - footerTop)));
        });

        return () => cancelAnimationFrame(raf);
    }, [expandedDescriptions, winSize]);

    const getDescriptionOverlayStyle = (postId) => {
        const style = {};
        const sideSpace = getSideSpace(postId);
        if (sideSpace !== null) style.width = Math.floor(sideSpace - 12);
        if (descBottom !== null) style.bottom = Math.max(0, descBottom - 1);
        return Object.keys(style).length ? style : undefined;
    };

    const measureDescriptions = useCallback(() => {
        setTruncatedDescriptions(prev => {
            let changed = false;
            const next = { ...prev };

            Object.entries(descriptionRefs.current).forEach(([postId, el]) => {
                if (!el) return;
                const isTruncated = el.scrollHeight > el.clientHeight + 1;
                if (next[postId] !== isTruncated) {
                    next[postId] = isTruncated;
                    changed = true;
                }
            });

            return changed ? next : prev;
        });
    }, []);

    useEffect(() => {
        const raf = requestAnimationFrame(measureDescriptions);
        window.addEventListener('resize', measureDescriptions);
        return () => {
            cancelAnimationFrame(raf);
            window.removeEventListener('resize', measureDescriptions);
        };
    }, [reelsPosts, measureDescriptions, mediaRatios, winSize]);

    const toggleDescription = useCallback((postId) => {
        setExpandedDescriptions(prev => ({ ...prev, [postId]: !prev[postId] }));
    }, []);

    const formatTextWithLinks = useCallback((text) => {
        if (!text || typeof text !== 'string') return text;

        const urlRegex = /(\b(https?:\/\/|www\.)[^\s]+|\b[\w.-]+\.(com|org|net|br|io|co|info|edu|in|gov|me|dev|app)[^\s]*)/gi;

        const parts = [];
        let lastIndex = 0;
        let match;

        const regex = new RegExp(urlRegex.source, urlRegex.flags);
        while ((match = regex.exec(text)) !== null) {
            if (match.index > lastIndex) {
                parts.push(text.substring(lastIndex, match.index));
            }

            const url = match[0];
            const displayUrl = url;
            let href = url;

            if (url.startsWith('www.')) {
                href = `https://${url}`;
            } else if (!url.startsWith('http://') && !url.startsWith('https://')) {
                href = `https://${url}`;
            }

            const punctuationRegex = /[.,;!?]+$/;
            const punctuationMatch = punctuationRegex.exec(url);

            if (punctuationMatch) {
                const cleanUrl = url.substring(0, punctuationMatch.index);
                const punctuation = punctuationMatch[0];

                if (cleanUrl.startsWith('www.')) {
                    href = `https://${cleanUrl}`;
                } else if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
                    href = `https://${cleanUrl}`;
                }

                parts.push(
                    <a
                        key={`${match.index}-link`}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="reel-text-link"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {cleanUrl}
                    </a>
                );
                parts.push(punctuation);
            } else {
                parts.push(
                    <a
                        key={`${match.index}-link`}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="reel-text-link"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {displayUrl}
                    </a>
                );
            }

            lastIndex = match.index + match[0].length;
        }

        if (lastIndex < text.length) {
            parts.push(text.substring(lastIndex));
        }

        return parts.length === 0 ? text : parts;
    }, []);

    const isVideoMedia = (link) => {
        if (!link) return false;
        return link.match(/\.(mp4|webm|ogg|mov)$/i) || link.includes('video');
    };

    // ======================== FETCH API ========================
    const fetchMuralReels = useCallback(async (pageNum) => {
        if (loading) return;
        setLoading(true);
        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) { window.location.href = "/"; return; }

            const response = await apiFeed.get(`/searchMural/${userId}/${pageNum}/12`, {
                headers: { Authorization: `Bearer ${token}` }
            });

            if (isMountedRef.current && response.data && response.data.data) {
                setReelsPosts(prev => {
                    const existingIds = new Set(prev.map(p => p.post_id));
                    const newPosts = response.data.data.filter(p => !existingIds.has(p.post_id));
                    return [...prev, ...newPosts];
                });

                if (pageNum >= (response.data.last_page || 1)) {
                    setHasMore(false);
                }
            }
        } catch (err) {
            if (isMountedRef.current) setError('Failed to load more posts');
        } finally {
            if (isMountedRef.current) setLoading(false);
        }
    }, [token, loading, userId]);

    useEffect(() => {
        if (initialPosts.length > 0 && page === 1) {
            setPage(2);
            return;
        }
        if (hasMore) {
            fetchMuralReels(page);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [page]);

    const lastReelRef = useCallback(node => {
        if (loading || !hasMore) return;
        if (reelsObserver.current) reelsObserver.current.disconnect();

        requestAnimationFrame(() => {
            reelsObserver.current = new IntersectionObserver(entries => {
                if (entries[0].isIntersecting && hasMore && !loading) {
                    setPage(prev => prev + 1);
                }
            }, { rootMargin: '400px', threshold: 0.1 });
            if (node) reelsObserver.current.observe(node);
        });
    }, [loading, hasMore]);

    // ======================== LIFECYCLE ========================
    useEffect(() => {
        isMountedRef.current = true;
        return () => { isMountedRef.current = false; };
    }, []);

    useLayoutEffect(() => {
        if (hasInitialScrolled.current) return;

        if (startIndex === 0) {
            hasInitialScrolled.current = true;
            if (!isReady) setIsReady(true);
            return;
        }

        const targetPost = reelsPosts[startIndex];
        const targetEl = targetPost && reelItemRefs.current[targetPost.post_id];
        if (!targetEl) return;

        const parent = containerRef.current;
        if (!parent) return;

        const prevSnap = parent.style.scrollSnapType;
        const prevBehavior = parent.style.scrollBehavior;

        parent.style.scrollSnapType = 'none';
        parent.style.scrollBehavior = 'auto';

        const targetOffset = targetEl.offsetTop;
        parent.scrollTop = targetOffset;

        hasInitialScrolled.current = true;

        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                parent.style.scrollSnapType = prevSnap || '';
                parent.style.scrollBehavior = prevBehavior || '';
                setIsReady(true);
            });
        });
    }, [startIndex, reelsPosts, isReady]);

    useEffect(() => {
        if (isReady) return;
        const t = setTimeout(() => {
            if (!hasInitialScrolled.current) {
                hasInitialScrolled.current = true;
                setIsReady(true);
            }
        }, 2000);
        return () => clearTimeout(t);
    }, [isReady]);

    useEffect(() => {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                const postId = entry.target.dataset.postId;
                const video = videoRefs.current[postId];
                if (!video) return;

                if (entry.isIntersecting) {
                    video.play().catch(() => {});
                    setPausedStates(prev => ({ ...prev, [postId]: false }));
                } else {
                    try { video.pause(); } catch (e) {}
                    video.currentTime = 0;
                }
            });
        }, { threshold: 0.6 });

        Object.values(reelItemRefs.current).forEach(el => {
            if (el) observer.observe(el);
        });

        return () => observer.disconnect();
    }, [reelsPosts]);

    const togglePlay = useCallback((postId) => {
        const video = videoRefs.current[postId];
        if (!video) return;
        if (video.paused) {
            video.play().catch(() => {});
            setPausedStates(prev => ({ ...prev, [postId]: false }));
        } else {
            video.pause();
            setPausedStates(prev => ({ ...prev, [postId]: true }));
        }
    }, []);

    const toggleMute = useCallback((postId) => {
        const video = videoRefs.current[postId];
        if (!video) return;
        video.muted = !video.muted;
        setMutedStates(prev => ({ ...prev, [postId]: video.muted }));
    }, []);

    // ======================== FOLLOW ========================
    const checkIsFollowed = useCallback(async (targetUserId) => {
        if (parseInt(targetUserId) === userId || checkingFollowStatuses[targetUserId] || followStatuses[targetUserId] !== undefined) return;
        setCheckingFollowStatuses(prev => ({ ...prev, [targetUserId]: true }));
        try {
            const response = await apiFeed.post('/isFollowed', { user_id: parseInt(targetUserId), follower_id: userId }, { headers: { Authorization: `Bearer ${token}` } });
            if (isMountedRef.current) setFollowStatuses(prev => ({ ...prev, [targetUserId]: !!response.data.is_followed }));
        } catch (err) {
            if (isMountedRef.current) setFollowStatuses(prev => ({ ...prev, [targetUserId]: false }));
        } finally {
            if (isMountedRef.current) setCheckingFollowStatuses(prev => ({ ...prev, [targetUserId]: false }));
        }
    }, [userId, token, checkingFollowStatuses, followStatuses]);

    const followUser = useCallback(async (targetUserId) => {
        setFollowLoadingStates(prev => ({ ...prev, [targetUserId]: true }));
        try {
            const response = await apiFeed.post('/follow', { user_id: parseInt(targetUserId), follower_id: userId }, { headers: { Authorization: `Bearer ${token}` } });
            if (isMountedRef.current && response.data.status !== 401) setFollowStatuses(prev => ({ ...prev, [targetUserId]: true }));
        } catch (err) { if (isMountedRef.current) setError('Failed to follow user'); }
        finally { if (isMountedRef.current) setFollowLoadingStates(prev => ({ ...prev, [targetUserId]: false })); }
    }, [token, userId]);

    const unfollowUser = useCallback(async (targetUserId) => {
        setFollowLoadingStates(prev => ({ ...prev, [targetUserId]: true }));
        try {
            const response = await apiFeed.post('/unFollow', { user_id: parseInt(targetUserId), follower_id: userId }, { headers: { Authorization: `Bearer ${token}` } });
            if (isMountedRef.current && response.data.status !== 401) setFollowStatuses(prev => ({ ...prev, [targetUserId]: false }));
        } catch (err) { if (isMountedRef.current) setError('Failed to unfollow user'); }
        finally { if (isMountedRef.current) setFollowLoadingStates(prev => ({ ...prev, [targetUserId]: false })); }
    }, [token, userId]);

    useEffect(() => {
        if (!reelsPosts.length) return;
        const uniqueUserIds = [...new Set(reelsPosts.map(p => (p.is_repost ? p.original_user_id : p.user_id)))];
        uniqueUserIds.forEach(uid => {
            if (parseInt(uid) !== userId && followStatuses[uid] === undefined && !checkingFollowStatuses[uid]) {
                checkIsFollowed(uid);
            }
        });
    }, [reelsPosts, userId, followStatuses, checkingFollowStatuses, checkIsFollowed]);

    // ======================== ACTIONS ========================
    const handleLike = useCallback(async (postId, currentLikes, isCurrentlyLiked) => {
        if (likingPosts[postId]) return;
        setLikingPosts(prev => ({ ...prev, [postId]: true }));
        try {
            const endpoint = isCurrentlyLiked ? '/unLike' : '/like';
            const response = await apiFeed.post(endpoint, { post_id: postId, user_id: userId }, { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
            if (isMountedRef.current && response.data.status !== 401) {
                setReelsPosts(prev => prev.map(post => post.post_id === postId ? {
                    ...post,
                    number_likes: isCurrentlyLiked ? Math.max(0, currentLikes - 1) : currentLikes + 1,
                    user_has_liked: !isCurrentlyLiked
                } : post));
            }
        } catch (err) { if (isMountedRef.current) setError('Failed to like'); }
        finally { if (isMountedRef.current) setLikingPosts(prev => ({ ...prev, [postId]: false })); }
    }, [token, likingPosts, userId]);

    const handleRepost = useCallback(async (originalPostId, originalUserId, originalDescription, originalMediaLink) => {
        if (repostingPosts[originalPostId]) return;
        setRepostingPosts(prev => ({ ...prev, [originalPostId]: true }));
        try {
            const repostData = { user_id: userId, description: originalDescription, media_link: originalMediaLink, is_repost: true, original_user_id: originalUserId, original_post_id: originalPostId };
            const response = await apiFeed.post('/rePosts', repostData, { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
            if (isMountedRef.current && response.data.status !== 401) {
                setReelsPosts(prev => prev.map(post => post.post_id === originalPostId ? { ...post, number_reposts: (post.number_reposts || 0) + 1 } : post));
            }
        } catch (err) { if (isMountedRef.current) setError('Failed to repost'); }
        finally { if (isMountedRef.current) setRepostingPosts(prev => ({ ...prev, [originalPostId]: false })); }
    }, [token, repostingPosts, userId]);

    // ======================== COMMENTS ========================
    const fetchComments = useCallback(async (postId, pageNum = 1) => {
        if (commentsLoadingRef.current[postId]) return;
        commentsLoadingRef.current[postId] = true;
        setCommentsLoading(prev => ({ ...prev, [postId]: true }));
        try {
            const response = await apiFeed.get(`/comments/${userId}/${postId}/${pageNum}/5`, { headers: { Authorization: `Bearer ${token}` } });
            if (isMountedRef.current) {
                setCommentsData(prev => ({
                    ...prev,
                    [postId]: {
                        data: pageNum === 1 ? response.data.data || [] : [...(prev[postId]?.data || []), ...(response.data.data || [])],
                        currentPage: pageNum, lastPage: response.data.last_page, hasMore: pageNum < response.data.last_page
                    }
                }));
            }
        } catch (err) { if (isMountedRef.current) setError('Failed to load comments'); }
        finally { commentsLoadingRef.current[postId] = false; if (isMountedRef.current) setCommentsLoading(prev => ({ ...prev, [postId]: false })); }
    }, [token, userId]);

    const toggleComments = useCallback(async (postId) => {
        if (expandedComments[postId]) setExpandedComments(prev => ({ ...prev, [postId]: false }));
        else { setExpandedComments(prev => ({ ...prev, [postId]: true })); await fetchComments(postId, 1); }
    }, [expandedComments, fetchComments]);

    const handleCommentMediaChange = useCallback((postId, e) => {
        const file = e.target.files[0];
        if (file) {
            setCommentMediaFiles(prev => ({ ...prev, [postId]: file }));

            const reader = new FileReader();
            reader.onloadend = () => {
                setCommentMediaPreviews(prev => ({
                    ...prev,
                    [postId]: { url: reader.result, type: file.type }
                }));
            };
            reader.readAsDataURL(file);
        }
        e.target.value = '';
    }, []);

    const removeCommentMedia = useCallback((postId) => {
        setCommentMediaFiles(prev => {
            const newState = { ...prev };
            delete newState[postId];
            return newState;
        });
        setCommentMediaPreviews(prev => {
            const newState = { ...prev };
            delete newState[postId];
            return newState;
        });
    }, []);

    const renderCommentMedia = useCallback((url) => {
        if (!url || typeof url !== 'string') return null;

        const isVideo = url.toLowerCase().match(/\.(mp4|webm|ogg)$/);
        const isImage = url.toLowerCase().match(/\.(jpeg|jpg|gif|png|webp)$/);

        if (isVideo) {
            return (
                <div className="reel-comment-media-container">
                    <video src={url} controls className="reel-comment-media" />
                </div>
            );
        } else if (isImage) {
            return (
                <div
                    className="reel-comment-media-container"
                    onClick={() => setModalImage(url)}
                    style={{ cursor: 'pointer' }}
                >
                    <img src={url} alt="Comment media" className="reel-comment-media" />
                </div>
            );
        }
        return null;
    }, []);

    const handleAddComment = useCallback(async (postId) => {
        const commentText = commentTexts[postId] || '';
        const mediaFile = commentMediaFiles[postId];

        if (!commentText.trim() && !mediaFile) return;
        setCommentingPosts(prev => ({ ...prev, [postId]: true }));
        try {
            const data = new FormData();
            data.append('post_id', postId);
            data.append('user_id', userId);
            data.append('comment', commentText);
            if (mediaFile) {
                data.append('media_link', mediaFile);
            }

            const response = await apiFeed.post('/comments', data, { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' } });
            if (isMountedRef.current && response.data.status !== 401) {
                await fetchComments(postId, 1);
                setCommentTexts(prev => ({ ...prev, [postId]: '' }));
                removeCommentMedia(postId);
                setReelsPosts(prev => prev.map(post => post.post_id === postId ? { ...post, number_comments: (post.number_comments || 0) + 1 } : post));
            }
        } catch (err) { if (isMountedRef.current) setError('Failed to comment'); }
        finally { if (isMountedRef.current) setCommentingPosts(prev => ({ ...prev, [postId]: false })); }
    }, [token, commentTexts, commentMediaFiles, fetchComments, userId, removeCommentMedia]);

    const handleDeleteComment = useCallback(async (postId, commentId) => {
        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }
            const response = await apiFeed.delete(`/comments/${commentId}`, {
                data: { user_id: userId },
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });

            if (isMountedRef.current) {
                if (response.data.status === 401) {
                    setError('Failed to delete comment');
                } else {
                    setCommentsData(prev => ({
                        ...prev,
                        [postId]: {
                            ...prev[postId],
                            data: prev[postId]?.data?.filter(c => c.id !== commentId) || []
                        }
                    }));
                    setReelsPosts(prev =>
                        prev.map(post =>
                            post.post_id === postId
                                ? { ...post, number_comments: Math.max(0, (post.number_comments || 1) - 1) }
                                : post
                        )
                    );
                }
            }
        } catch (err) {
            if (isMountedRef.current) setError('Failed to delete comment');
        }
    }, [token, userId]);

    useEffect(() => {
        if (Object.keys(commentsData).length === 0) return;

        const checkSentinels = () => {
            Object.entries(commentSentinelRefs.current).forEach(([postIdStr, node]) => {
                if (!node) return;
                const postId = parseInt(postIdStr, 10);
                const meta = commentsDataRef.current[postId];
                if (!meta?.hasMore) return;
                if (commentsLoadingRef.current[postId]) return;

                const rect = node.getBoundingClientRect();
                const isVisible = rect.top < window.innerHeight + 200 && rect.bottom > -200;
                if (isVisible) {
                    fetchComments(postId, (meta.currentPage || 1) + 1);
                }
            });
        };

        const t = setTimeout(checkSentinels, 100);

        document.addEventListener('scroll', checkSentinels, true);
        window.addEventListener('resize', checkSentinels);
        return () => {
            clearTimeout(t);
            document.removeEventListener('scroll', checkSentinels, true);
            window.removeEventListener('resize', checkSentinels);
        };
    }, [commentsData, fetchComments]);

    const renderFollowButton = useCallback((targetUserId) => {
        if (parseInt(targetUserId) === userId) return null;
        if (checkingFollowStatuses[targetUserId]) return <button className="reel-follow-btn" disabled>Loading...</button>;
        if (followLoadingStates[targetUserId]) return <button className="reel-follow-btn" disabled>{followStatuses[targetUserId] ? 'Unfollowing...' : 'Following...'}</button>;
        if (followStatuses[targetUserId]) return <button className="reel-follow-btn reel-following-btn" onClick={() => unfollowUser(targetUserId)}>Following</button>;
        return <button className="reel-follow-btn reel-follow-primary-btn" onClick={() => followUser(targetUserId)}>Follow</button>;
    }, [userId, checkingFollowStatuses, followLoadingStates, followStatuses, followUser, unfollowUser]);

    const renderImageModal = () => {
        if (!modalImage) return null;
        return (
            <div
                className="reel-image-modal"
                onClick={() => setModalImage(null)}
            >
                <img
                    src={modalImage}
                    alt="Enlarged preview"
                    className="reel-image-modal-img"
                />
                <button
                    type="button"
                    className="reel-image-modal-close"
                    onClick={() => setModalImage(null)}
                >
                    <FaTimes />
                </button>
            </div>
        );
    };

    // ===== Loading state =====
    if (!reelsPosts || reelsPosts.length === 0) {
        return (
            <div className="reels-page d-flex flex-column justify-content-center align-items-center">
                <Spinner color="light" />
            </div>
        );
    }

    return (
        <div className="reels-page">
            <div className="reels-header-overlay">
                <Button color="link" className="text-white" onClick={handleGoBack}>
                    <BsArrowLeft size={24} />
                </Button>
            </div>

            <div
                ref={containerRef}
                className={`reels-container${!isReady ? ' reels-not-ready' : ''}`}
            >
                {error && <Alert color="danger" fade={false} className="reels-alert">{error}</Alert>}

                {reelsPosts.map((post, index) => {
                    const isLast = index === reelsPosts.length - 1;
                    const isRepost = post.is_repost === true || post.is_repost === 1;
                    const displayUserId = isRepost ? post.original_user_id : post.user_id;
                    const displayName = isRepost ? post.original_user_name : post.name;
                    const displayPhoto = isRepost ? post.original_user_photo : post.photo;
                    const photo = isValidPhoto(displayPhoto) ? displayPhoto : getInitialsImage(displayName);

                    const hasLiked =
                        post.user_has_liked === 1 ||
                        post.user_has_liked === '1' ||
                        post.user_has_liked === true ||
                        post.user_has_liked === 'true';

                    const isLiking = likingPosts[post.post_id] || false;
                    const isCommenting = commentingPosts[post.post_id] || false;
                    const isCommentsExpanded = expandedComments[post.post_id] || false;
                    const postComments = commentsData[post.post_id]?.data || [];
                    const currentCommentText = commentTexts[post.post_id] || '';
                    const isCommentsLoading = commentsLoading[post.post_id] || false;
                    const isReposting = repostingPosts[post.post_id] || false;
                    const isPaused = pausedStates[post.post_id] || false;
                    const isMuted = mutedStates[post.post_id] !== false;
                    const isVerifiedAuthor = isRepost ? (post.original_verified_profile === true) : (post.verified_profile === true);
                    const commentsHasMore = commentsData[post.post_id]?.hasMore || false;
                    const isVideo = isVideoMedia(post.media_link);
                    const commentMediaPreview = commentMediaPreviews[post.post_id];

                    const isDescriptionExpanded = expandedDescriptions[post.post_id] || false;
                    const showSeeMore = truncatedDescriptions[post.post_id] === true;

                    return (
                        <div
                            key={post.post_id}
                            ref={el => {
                                reelItemRefs.current[post.post_id] = el;
                                observePost(post.post_id, el);
                                if (isLast && lastReelRef) lastReelRef(el);
                            }}
                            className="reel-item"
                            data-post-id={post.post_id}
                        >
                            {isVideo ? (
                                <>
                                    <video
                                        ref={el => { videoRefs.current[post.post_id] = el; }}
                                        src={post.media_link}
                                        className="reel-media"
                                        loop playsInline muted autoPlay preload="metadata"
                                        onLoadedMetadata={(e) => saveMediaRatio(post.post_id, e.target.videoWidth, e.target.videoHeight)}
                                        onClick={() => togglePlay(post.post_id)}
                                    />
                                    {isPaused && (
                                        <div className="reel-play-overlay" onClick={() => togglePlay(post.post_id)}>
                                            <FaPlay size={70} color="rgba(255,255,255,0.85)" />
                                        </div>
                                    )}
                                    <button className="reel-mute-btn" onClick={() => toggleMute(post.post_id)}>
                                        {isMuted ? '🔇' : '🔊'}
                                    </button>
                                </>
                            ) : (
                                <img
                                    src={post.media_link}
                                    className="reel-media"
                                    alt="Post"
                                    onLoad={(e) => saveMediaRatio(post.post_id, e.target.naturalWidth, e.target.naturalHeight)}
                                />
                            )}

                            <div className="reel-actions">
                                <button className="reel-action-btn" onClick={() => handleLike(post.post_id, post.number_likes, hasLiked)} disabled={isLiking}>
                                    <AiFillHeart size={32} color={hasLiked ? '#ed4956' : '#ffffff'} />
                                    <span className="reel-action-count">{formatViews(post.number_likes) || 0}</span>
                                </button>

                                <button className="reel-action-btn" onClick={() => toggleComments(post.post_id)}>
                                    <FaCommentDots size={30} color="#ffffff" />
                                    <span className="reel-action-count">{formatViews(post.number_comments) || 0}</span>
                                </button>

                                <button className="reel-action-btn" onClick={() => handleRepost(post.post_id, post.original_user_id || post.user_id, post.description, post.media_link)} disabled={isReposting}>
                                    <BiRepost size={34} color="#ffffff" />
                                    <span className="reel-action-count">{formatViews(post.number_reposts) || 0}</span>
                                </button>

                                {/* NOVO: Botão de visualizações (não clicável) */}
                                <button
                                    className="reel-action-btn"
                                    title="Visualizações"
                                    style={{ pointerEvents: 'none', cursor: 'default' }}
                                >
                                    <SiSimpleanalytics size={30} color="#ffffff" />
                                    <span className="reel-action-count">{formatViews(post.count_views) || 0}</span>
                                </button>
                            </div>

                            <div className="reel-info" style={getInfoStyle(post.post_id)}>
                                {isRepost && (
                                    <div className="reel-repost-indicator">
                                        <BiRepost size={14} style={{ marginRight: '5px' }} />
                                        <small>
                                            <strong>{post.name}</strong>
                                            {post.verified_profile === true && <RiVerifiedBadgeFill className="verified-badge" size={14} />}
                                            {' '}reposted
                                        </small>
                                    </div>
                                )}

                                <div className="reel-user-row">
                                    <Link to={`/profile/${displayUserId}`}>
                                        <img src={photo} alt={displayName} className="reel-user-photo" />
                                    </Link>

                                    <strong className="reel-username">
                                        <span className="reel-username-text">{displayName}</span>
                                        {isVerifiedAuthor && <RiVerifiedBadgeFill className="verified-badge reel-verified-badge" size={14} />}
                                    </strong>

                                    {renderFollowButton(displayUserId)}
                                </div>

                                {post.description && (
                                    <>
                                        <p
                                            className="reel-description"
                                            ref={el => { descriptionRefs.current[post.post_id] = el; }}
                                        >
                                            {formatTextWithLinks(post.description)}
                                        </p>
                                        {showSeeMore && (
                                            <button
                                                type="button"
                                                className="reel-see-more-btn"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    toggleDescription(post.post_id);
                                                }}
                                            >
                                                See more
                                            </button>
                                        )}
                                    </>
                                )}
                            </div>

                            {isDescriptionExpanded && post.description && (
                                <div
                                    className="reel-description-overlay"
                                    style={getDescriptionOverlayStyle(post.post_id)}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <div className="reel-description-header">
                                        <span>Description</span>
                                        <button
                                            className="reel-description-close"
                                            onClick={() => toggleDescription(post.post_id)}
                                        >
                                            <FaTimes />
                                        </button>
                                    </div>

                                    <div className="reel-description-body">
                                        {formatTextWithLinks(post.description)}
                                    </div>
                                </div>
                            )}

                            {isCommentsExpanded && (
                                <div className="reel-comments-overlay" onClick={(e) => e.stopPropagation()}>
                                    <div className="reel-comments-header">
                                        <span>Comments</span>
                                        <button className="reel-comments-close" onClick={() => toggleComments(post.post_id)}>
                                            <FaTimes />
                                        </button>
                                    </div>

                                    <div className="reel-comments-list">
                                        {isCommentsLoading && postComments.length === 0 ? (
                                            <p className="reel-comments-empty">Loading...</p>
                                        ) : postComments.length > 0 ? (
                                            <>
                                                {postComments.map((comment) => (
                                                    <div key={comment.id} className="reel-comment-item">
                                                        <Link to={`/profile/${comment.user_id}`}>
                                                            <img src={isValidPhoto(comment.photo) ? comment.photo : getInitialsImage(comment.name)} alt={comment.name} className="reel-comment-photo" />
                                                        </Link>
                                                        <div className="reel-comment-content">
                                                            <strong className="reel-comment-name">
                                                                {comment.name}
                                                                {comment.verified_profile === true && <RiVerifiedBadgeFill className="verified-badge reel-verified-badge" size={12} />}
                                                            </strong>
                                                            <p className="reel-comment-text">
                                                                {formatTextWithLinks(comment.comment)}
                                                            </p>
                                                            {comment.media_link_comment && renderCommentMedia(comment.media_link_comment)}
                                                            <small className="reel-comment-date">{new Date(comment.created_at).toLocaleString()}</small>
                                                        </div>
                                                        {(parseInt(comment.user_id) === userId || parseInt(post.user_id) === userId) && (
                                                            <button
                                                                className="reel-comment-delete"
                                                                onClick={() => handleDeleteComment(post.post_id, comment.id)}
                                                                title="Delete comment"
                                                            >
                                                                ×
                                                            </button>
                                                        )}
                                                    </div>
                                                ))}

                                                {commentsHasMore && (
                                                    <div
                                                        ref={el => { commentSentinelRefs.current[post.post_id] = el; }}
                                                        className="reel-comments-sentinel"
                                                        style={{ height: 20, width: '100%' }}
                                                        aria-hidden="true"
                                                    />
                                                )}
                                            </>
                                        ) : (
                                            <p className="reel-comments-empty">No comments yet</p>
                                        )}
                                    </div>

                                    {commentMediaPreview && (
                                        <div className="reel-comment-media-preview-wrap">
                                            <div className="reel-comment-media-preview">
                                                {commentMediaPreview.type.startsWith('video') ? (
                                                    <video
                                                        src={commentMediaPreview.url}
                                                        className="reel-comment-media-preview-item"
                                                        controls
                                                    />
                                                ) : (
                                                    <img
                                                        src={commentMediaPreview.url}
                                                        alt="Preview"
                                                        className="reel-comment-media-preview-item"
                                                    />
                                                )}
                                                <button
                                                    type="button"
                                                    className="reel-comment-media-remove-btn"
                                                    onClick={() => removeCommentMedia(post.post_id)}
                                                    title="Remove media"
                                                >
                                                    ×
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    <div className="reel-comment-form">
                                        <Input
                                            type="textarea"
                                            value={currentCommentText || ''}
                                            onChange={(e) => {
                                                const val = e?.target?.value ?? '';
                                                setCommentTexts(prev => ({ ...prev, [post.post_id]: val }));
                                            }}
                                            placeholder="Add a comment..."
                                            rows={1}
                                            className="reel-comment-input"
                                        />
                                        <input
                                            type="file"
                                            ref={el => { commentFileInputRefs.current[post.post_id] = el; }}
                                            onChange={(e) => handleCommentMediaChange(post.post_id, e)}
                                            accept="image/*,video/*"
                                            style={{ display: 'none' }}
                                        />
                                        <button
                                            type="button"
                                            className="reel-comment-media-btn"
                                            onClick={() => commentFileInputRefs.current[post.post_id]?.click()}
                                            title="Attach image or video"
                                        >
                                            <FaImage size={16} />
                                        </button>
                                        <Button color="primary" size="sm" onClick={() => handleAddComment(post.post_id)} disabled={(!currentCommentText.trim() && !commentMediaFiles[post.post_id]) || isCommenting} className="reel-comment-submit">
                                            {isCommenting ? '...' : 'Post'}
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}

                {loading && (
                    <div className="reel-loading-spinner">
                        <Spinner color="light" />
                    </div>
                )}
            </div>

            {renderImageModal()}

            <Footer showOnScroll={true} />
        </div>
    );
}