'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import KakaoMap from '@/components/KakaoMap'
import { API, recentlyVerified, request, type Box } from '@/lib/api'

type Point = { lat: number; lng: number }
type UserLocation = Point & { accuracy: number }
type Bounds = { swLat: number; swLng: number; neLat: number; neLng: number }
type SourceFilter = 'ALL' | 'USER' | 'PUBLIC'
const sourceOptions: { value: SourceFilter; label: string }[] = [
  { value: 'ALL', label: '전체' },
  { value: 'USER', label: '사용자 제보' },
  { value: 'PUBLIC', label: '공공자료' },
]
const radiusOptions = [500, 1500, 3000, 5000] as const
const defaultRadius = 1500

function radiusLabel(radius: number) {
  return radius < 1000 ? `${radius}m` : `${radius / 1000}km`
}

function distanceMeters(a: Point, b: Point) {
  const lat = (a.lat - b.lat) * 111_000
  const lng = (a.lng - b.lng) * 88_000
  return Math.hypot(lat, lng)
}

export default function Home() {
  const [boxes, setBoxes] = useState<Box[]>([])
  const [selected, setSelected] = useState<Box | null>(null)
  const [moveTo, setMoveTo] = useState<Point | null>(null)
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null)
  const [initialLocationResolved, setInitialLocationResolved] = useState(false)
  const [tracking, setTracking] = useState(false)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('ALL')
  const [showMapTip, setShowMapTip] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [isNearby, setIsNearby] = useState(false)
  const [radius, setRadius] = useState(defaultRadius)
  const [nearbyView, setNearbyView] = useState<{ point: Point; radius: number; fit: boolean } | null>(null)
  const [isMapCenter, setIsMapCenter] = useState(false)
  const radiusRef = useRef(defaultRadius)
  const sourceFilterRef = useRef<SourceFilter>('ALL')
  const searchCenter = useRef<Point | null>(null)
  const sequence = useRef(0)
  const nearbyMode = useRef(false)
  const following = useRef(false)
  const watchId = useRef<number | null>(null)
  const locateRef = useRef<() => void>(() => {})
  const lastNearby = useRef<{ point: Point; at: number } | null>(null)
  const nearbyRequestInFlight = useRef(false)

  useEffect(() => () => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current)
    watchId.current = null
  }, [])

  const loadNearby = async (point: Point, force = false, fit = true) => {
    if (nearbyRequestInFlight.current && !force) return
    nearbyRequestInFlight.current = true
    const id = ++sequence.current
    nearbyMode.current = true
    searchCenter.current = point
    setIsNearby(true)
    setNearbyView({ point, radius: radiusRef.current, fit })
    try {
      const params = new URLSearchParams({ lat: String(point.lat), lng: String(point.lng), radius: String(radiusRef.current), limit: '1000' })
      if (sourceFilterRef.current !== 'ALL') params.set('sourceType', sourceFilterRef.current)
      const rows = await request<Box[]>(`/boxes/nearby?${params}`)
      if (id === sequence.current && nearbyMode.current) {
        setBoxes(rows)
        setLoaded(true)
        setError('')
        if (!lastNearby.current) setMessage(rows.length === 1000 ? '주변 수거함을 최대 1,000개까지 표시합니다.' : `주변 수거함 ${rows.length}개를 찾았습니다.`)
        lastNearby.current = { point, at: Date.now() }
      }
    } catch (cause) {
      if (id === sequence.current) {
        nearbyMode.current = false
        setIsNearby(false)
        setError((cause as Error).message)
      }
    } finally {
      nearbyRequestInFlight.current = false
    }
  }

  const onBounds = (_bounds: Bounds, center: Point) => {
    if (!following.current && !searchCenter.current) {
      setIsMapCenter(true)
      void loadNearby(center, true)
    }
  }

  const onMapDragEnd = (center: Point) => {
    lastNearby.current = null
    void loadNearby(center, true, false)
  }

  const onSearchResult = (center: Point) => {
    lastNearby.current = null
    void loadNearby(center, true)
  }

  const locate = () => {
    if (!navigator.geolocation) {
      setError('이 기기에서 위치 정보를 사용할 수 없습니다.')
      setInitialLocationResolved(true)
      return
    }
    setError('')
    following.current = true
    nearbyMode.current = true
    setIsMapCenter(false)
    setIsNearby(true)
    if (watchId.current !== null) {
      if (userLocation) {
        setMoveTo({ lat: userLocation.lat, lng: userLocation.lng })
        lastNearby.current = null
        void loadNearby(userLocation, true)
      }
      return
    }
    setTracking(true)
    setMessage('현재 위치를 찾는 중입니다.')
    watchId.current = navigator.geolocation.watchPosition(position => {
      const point = { lat: position.coords.latitude, lng: position.coords.longitude }
      const accuracy = Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : 1000
      setUserLocation({ ...point, accuracy })
      setInitialLocationResolved(true)
      setMessage('')
      if (following.current) {
        setMoveTo(point)
        const previous = lastNearby.current
        if (!previous || (distanceMeters(point, previous.point) >= 100 && Date.now() - previous.at >= 15_000)) {
          void loadNearby(point)
        }
      }
    }, () => {
      setTracking(false)
      setUserLocation(null)
      setInitialLocationResolved(true)
      setMessage('')
      setError('위치 권한과 기기의 위치 설정을 확인해주세요.')
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current)
      watchId.current = null
      following.current = false
      nearbyMode.current = false
      setIsNearby(false)
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 })
  }

  useEffect(() => {
    locateRef.current = locate
  })

  useEffect(() => {
    locateRef.current()
  }, [])

  useEffect(() => {
    if (!message || message.includes('찾는 중')) return
    const timer = window.setTimeout(() => setMessage(''), 4500)
    return () => window.clearTimeout(timer)
  }, [message])

  const searchAddress = () => {
    following.current = false
    nearbyMode.current = false
    sequence.current += 1
    setIsMapCenter(true)
    setIsNearby(false)
    setLoaded(false)
    setBoxes([])
    setQuery(search)
  }

  const changeRadius = (value: number) => {
    if (value === radiusRef.current) return
    radiusRef.current = value
    setRadius(value)
    lastNearby.current = null
    if (searchCenter.current) {
      setLoaded(false)
      setBoxes([])
      void loadNearby(searchCenter.current, true)
    }
  }

  const changeSource = (value: SourceFilter) => {
    if (value === sourceFilterRef.current) return
    sequence.current += 1
    sourceFilterRef.current = value
    setSourceFilter(value)
    setSelected(null)
    setLoaded(false)
    setBoxes([])
    lastNearby.current = null
    if (searchCenter.current) void loadNearby(searchCenter.current, true, false)
  }

  // Keep the visible result correct even while an older API process ignores sourceType.
  const visibleBoxes = sourceFilter === 'ALL'
    ? boxes
    : boxes.filter(box => box.sourceType === sourceFilter)
  const nextRadius = radiusOptions.find(value => value > radius)

  return <main className="relative h-[100dvh] overflow-hidden bg-cream">
    {initialLocationResolved
      ? <KakaoMap boxes={visibleBoxes} onBounds={onBounds} onUserMove={() => { following.current = false; sequence.current += 1; setIsMapCenter(true) }} onDragEnd={onMapDragEnd} onSearchResult={onSearchResult} onBox={setSelected} moveTo={moveTo} nearbyView={isNearby ? nearbyView : null} userLocation={userLocation} searchTerm={query} />
      : <div className="flex h-full items-center justify-center text-sm text-ink">내 위치를 확인하는 중...</div>}
    <div className="absolute left-4 right-4 top-4 z-10 mx-auto max-w-xl">
      <div className="flex items-center gap-2 rounded-2xl bg-white p-2 shadow-xl">
        <div className="pl-2 text-xl">♻</div>
        <input aria-label="주소 검색" placeholder="동네나 주소 검색" className="min-w-0 flex-1 p-2 outline-none" value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') searchAddress() }} />
        <button onClick={searchAddress} className="rounded-xl bg-leaf px-4 py-2 font-semibold text-white">검색</button>
      </div>
      {error && <p className="mt-2 rounded-xl bg-white p-3 text-sm text-red-600 shadow">{error}</p>}
      <div className="mt-2 flex w-fit max-w-full gap-1 rounded-2xl bg-white/95 p-1 shadow" role="group" aria-label="수거함 위치 출처 선택">
        {sourceOptions.map(option => <button key={option.value} type="button" aria-pressed={sourceFilter === option.value} onClick={() => changeSource(option.value)} className={`rounded-xl px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${sourceFilter === option.value ? 'bg-ink text-white' : 'text-ink hover:bg-cream'}`}>{option.label}</button>)}
      </div>
      <Link href="/move-out" className="mt-2 inline-flex items-center gap-2 rounded-xl bg-ink px-3 py-2 text-xs font-semibold text-white shadow">📦 이사 정리 · 대형폐기물 배출 안내</Link>
      {loaded && visibleBoxes.length === 0 && !error && <div className="mt-2 rounded-2xl bg-white/95 p-4 text-center text-sm shadow">
        <p>{sourceFilter === 'USER' ? '이 주변에는 승인된 신규 위치 제보가 아직 없어요. 공공자료도 확인해보세요.' : `${isMapCenter ? '지도 중심' : '내 위치'}에서 ${radiusLabel(radius)} 안에 수거함이 없어요.`}</p>
        {isNearby && nextRadius && <button type="button" className="mt-2 font-semibold text-leaf underline underline-offset-2" onClick={() => changeRadius(nextRadius)}>반경 {radiusLabel(nextRadius)}로 넓혀서 다시 찾기</button>}
      </div>}
    </div>
    {message && <button type="button" aria-live="polite" aria-label={`${message} · 닫기`} onClick={() => setMessage('')} className="absolute bottom-36 left-4 z-10 max-w-[calc(100%-2rem)] rounded-full bg-white/95 px-3 py-2 text-left text-xs font-medium text-ink shadow-lg sm:bottom-24 sm:text-sm">
      <span aria-hidden="true" className="mr-1.5 text-leaf">ⓘ</span>{message}
    </button>}
    <div className="absolute bottom-24 right-4 z-10 flex flex-col items-end">
      {showMapTip && <div id="map-tip" className="mb-2 w-64 rounded-2xl bg-white/95 p-4 text-xs leading-5 text-ink shadow-lg">
        <p className="font-bold">지도 표시 안내</p>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {sourceFilter !== 'USER' && <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-[#20845a]" />공공자료</span>}
          {sourceFilter !== 'PUBLIC' && <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-[#2878e5]" />사용자 제보</span>}
        </div>
        <p className="mt-2 text-gray-600">{sourceFilter === 'USER' ? '관리자가 승인한 신규 위치 제보만 표시해요.' : '공공자료 좌표는 실제 설치 위치와 다를 수 있어요.'}</p>
      </div>}
      <button type="button" aria-expanded={showMapTip} aria-controls="map-tip" onClick={() => setShowMapTip(value => !value)} className="rounded-full bg-white/95 px-3 py-2 text-xs font-semibold text-ink shadow-lg">
        ⓘ 지도 팁{loaded && ` · ${visibleBoxes.length}곳`}
      </button>
    </div>
    <div className="absolute bottom-6 left-4 right-4 z-10 mx-auto flex max-w-xl items-end justify-between">
      <div className="flex flex-col items-start gap-2">
        {isNearby && <label className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-ink shadow-[0_3px_14px_rgba(24,54,39,0.12)]">
          {isMapCenter ? '지도 중심 반경' : '내 위치 반경'}
          <select aria-label="수거함 검색 반경" value={radius} onChange={event => changeRadius(Number(event.target.value))} className="bg-transparent text-sm font-semibold text-leaf outline-offset-2">
            {radiusOptions.map(value => <option key={value} value={value}>{radiusLabel(value)}</option>)}
          </select>
        </label>}
        <button onClick={locate} className="flex items-center gap-2 rounded-full bg-white px-5 py-4 font-semibold shadow-lg">
        {tracking && userLocation && <span className="live-button-dot" aria-hidden="true" />}
        <span>{tracking ? (userLocation ? '내 위치 · 실시간' : '위치 찾는 중') : '◎ 내 위치'}</span>
        </button>
      </div>
      <Link href="/report" className="rounded-full bg-ink px-6 py-4 font-semibold text-white shadow-lg">＋ 수거함 제보</Link>
    </div>
    {selected && <div className="absolute inset-0 z-20 flex items-end bg-black/20" onClick={() => setSelected(null)}>
      <section onClick={event => event.stopPropagation()} className="safe-bottom max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl">
        <div className="mx-auto mb-5 h-1 w-10 rounded-full bg-gray-300" />
        <div className="mb-2 flex items-center justify-between"><h2 className="text-xl font-bold">{selected.name}</h2><button onClick={() => setSelected(null)} aria-label="닫기">✕</button></div>
        <p className="text-sm text-gray-600">{selected.address || '주소 정보 없음'}<br />{selected.lat.toFixed(5)}, {selected.lng.toFixed(5)}</p>
        <div className="my-4 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-cream px-3 py-1">{selected.sourceType === 'PUBLIC' ? '공공자료 기반 위치' : '관리자 승인 사용자 제보 위치'}</span><span className="rounded-full bg-cream px-3 py-1">{recentlyVerified(selected) ? '최근 사진 확인됨' : selected.lastPhotoVerifiedAt ? '사진 확인 오래됨' : '사진 확인 전'}</span></div>
        {selected.sourceType === 'PUBLIC' && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">표시된 곳은 공공데이터의 좌표예요. 건물 안에 수거함이 있다는 뜻은 아니며, 실제 설치 위치는 현장에서 확인해야 해요.{selected.sourceAsOf && <span className="mt-1 block text-xs">자료 기준일: {selected.sourceAsOf}</span>}</p>}
        {selected.lastPhotoVerifiedAt && <><p className="mt-3 text-sm text-gray-600">마지막 사진 확인: {new Date(selected.lastPhotoVerifiedAt).toLocaleDateString('ko-KR')}</p><Image unoptimized width={600} height={320} className="mt-3 max-h-44 w-full rounded-xl object-cover" src={`${API}/api/v1/boxes/${selected.id}/photo`} alt="관리자가 승인한 수거함 현장 사진" /></>}
        <div className="mt-5 grid grid-cols-2 gap-2"><Link href={`/report?boxId=${selected.id}&type=EXISTS`} className="rounded-xl bg-leaf p-3 text-center font-bold text-white">여기 있어요</Link><Link href={`/report?boxId=${selected.id}&type=REMOVED`} className="rounded-xl bg-cream p-3 text-center font-bold">없어졌어요</Link></div>
        <Link href={`/report?boxId=${selected.id}&type=LOCATION_ERROR`} className="mt-3 block rounded-xl border p-3 text-center font-semibold">위치가 달라요 · 사진 제보</Link>
        <a className="mt-3 block rounded-xl border p-3 text-center font-semibold" href={`https://map.kakao.com/link/to/${encodeURIComponent(selected.name)},${selected.lat},${selected.lng}`}>카카오맵 길찾기 ↗</a>
      </section>
    </div>}
  </main>
}
