// Account-area switch rendered at the sidebar footer.
window.__ModuleLoader__.load({
  id: 'dsh-zhipu-free-task',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const AUTO_PATH = '/zhipu-free/auto'
    const ALL_SESSIONS_ID = '*'
    const loadUrl = `${AUTO_PATH}?sessionId=${encodeURIComponent(ALL_SESSIONS_ID)}`

    function AutoSwitch(props) {
      const wide = props.wide !== false
      const [enabled, setEnabled] = React.useState(false)
      const [configured, setConfigured] = React.useState(null)
      const [phase, setPhase] = React.useState('loading')
      const [error, setError] = React.useState('')
      const [reloadToken, setReloadToken] = React.useState(0)

      React.useEffect(() => {
        let cancelled = false
        setPhase('loading')
        setError('')
        setConfigured(null)
        fetch(loadUrl, {
          headers: { accept: 'application/json' },
          cache: 'no-store',
        })
          .then(async (response) => {
            const body = await response.json().catch(() => ({}))
            if (!response.ok || !body.ok) throw new Error(body.error || `HTTP ${response.status}`)
            return body
          })
          .then((body) => {
            if (cancelled) return
            setEnabled(body.enabled === true)
            setConfigured(body.configured === true)
            setPhase('ready')
          })
          .catch((reason) => {
            if (cancelled) return
            setPhase('error')
            setError(reason && reason.message ? reason.message : '请求失败')
          })
        return () => {
          cancelled = true
        }
      }, [reloadToken])

      async function toggle() {
        if (phase === 'loading' || phase === 'saving') return
        const next = !enabled
        setPhase('saving')
        setError('')
        try {
          const response = await fetch(AUTO_PATH, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId: ALL_SESSIONS_ID, enabled: next }),
          })
          const body = await response.json().catch(() => ({}))
          if (!response.ok || !body.ok) throw new Error(body.error || `HTTP ${response.status}`)
          setEnabled(body.enabled === true)
          setConfigured(body.configured === true)
          setPhase('ready')
        } catch (reason) {
          setPhase('error')
          setError(reason && reason.message ? reason.message : '请求失败')
        }
      }

      function handleClick() {
        if (phase === 'error') {
          setError('')
          setReloadToken((value) => value + 1)
          return
        }
        void toggle()
      }

      const disabled = phase === 'loading' || phase === 'saving'
      const statusText =
        phase === 'loading'
          ? '读取中'
          : phase === 'saving'
            ? '保存中'
            : phase === 'error'
              ? '重试'
              : configured === false
                ? '未配置 API Key'
                : enabled
                  ? '已开启'
                  : '已关闭'
      const title =
        phase === 'error'
          ? `智谱自动分配暂不可用：${error}。点击重新读取状态。`
          : configured === false
            ? '当前未配置 API Key，请先打开 /zhipu-free/setup 保存。'
            : '打开后，主助手会把所有会话中的独立、低风险文字任务自动交给智谱免费模型；关闭后只是不再自动分配，工具仍在，可按需手动调用。'

      const wideTrack = wide ? 36 : 30
      const wideHeight = wide ? 20 : 16
      const knob = wide ? 16 : 12
      const knobTop = (wideHeight - knob) / 2
      const track = h(
        'span',
        {
          'aria-hidden': true,
          style: {
            position: 'relative',
            display: 'inline-block',
            width: `${wideTrack}px`,
            height: `${wideHeight}px`,
            flex: `0 0 ${wideTrack}px`,
            borderRadius: '999px',
            backgroundColor: enabled
              ? 'var(--dsw-alias-brand-primary)'
              : 'var(--dsw-alias-border-l2)',
            transition: 'background-color 120ms ease',
          },
        },
        h('span', {
          style: {
            position: 'absolute',
            top: `${knobTop}px`,
            left: enabled ? `${wideTrack - knob - 2}px` : '2px',
            width: `${knob}px`,
            height: `${knob}px`,
            borderRadius: '50%',
            backgroundColor: 'var(--dsw-alias-bg-base)',
            transition: 'left 120ms ease',
          },
        }),
      )

      const buttonStyle = wide
        ? {
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            width: '100%',
            boxSizing: 'border-box',
            margin: '0 0 8px 0',
            padding: '10px 12px',
            border: '1px solid var(--dsw-alias-border-l1)',
            borderRadius: '10px',
            background: 'var(--dsw-alias-bg-layer-1)',
            color: 'var(--dsw-alias-label-primary)',
            font: 'inherit',
            fontSize: '14px',
            fontWeight: 600,
            lineHeight: '20px',
            textAlign: 'left',
            cursor: disabled ? 'wait' : 'pointer',
            opacity: disabled ? 0.7 : 1,
          }
        : {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '4px',
            border: 0,
            borderRadius: '8px',
            background: 'transparent',
            cursor: disabled ? 'wait' : 'pointer',
            opacity: disabled ? 0.7 : 1,
          }

      return h(
        'button',
        {
          type: 'button',
          role: 'switch',
          'aria-checked': enabled,
          'aria-label': '智谱自动分配',
          'aria-busy': phase === 'loading' || phase === 'saving',
          disabled,
          title,
          onClick: handleClick,
          style: buttonStyle,
        },
        track,
        wide ? h('span', null, '智谱自动分配') : null,
        wide
          ? h(
              'span',
              {
                style: {
                  marginLeft: 'auto',
                  fontSize: '13px',
                  fontWeight: 500,
                  color:
                    phase === 'error' || configured === false
                      ? 'var(--dsw-alias-state-warn-primary)'
                      : 'var(--dsw-alias-label-secondary)',
                },
              },
              statusText,
            )
          : null,
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.footer.action', () =>
          ctx.slots.register(
            {
              name: 'sidebar.footer.action',
              id: 'zhipu-free-task-auto',
              order: 10,
              label: '智谱自动分配',
            },
            AutoSwitch,
          ),
        )
      },
    }
  },
})
