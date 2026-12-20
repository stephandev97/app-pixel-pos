// OrderFinished.js
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import Slide from '@mui/material/Slide';
import Typography from '@mui/material/Typography';
import Zoom from '@mui/material/Zoom';
import { forwardRef, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

// ✅ mismo print que en Orders, con logo + pageStyle + tipografía
import {
  toggleFinishOrder,
  toggleHome,
  toggleOrders,
  toggleTestOrders,
} from '../../redux/actions/actionsSlice';
import { ButtonFinished, Container } from './OrderFinishedStyles';
import PrintTicket58 from '../../components/print/PrintTicket58';

const Transition = forwardRef(function Transition(props, ref) {
  return <Slide direction="up" ref={ref} {...props} />;
});

const OrderFinished = () => {
  const dispatch = useDispatch();
  const showFinished = useSelector((s) => s.actions.finishOrder);
  const status = useSelector((s) => s.orders.status);
  const lastOrder = useSelector((s) => s.orders.lastCreatedOrder);

  const isSaving = status === 'loading';

  const [printStatus, setPrintStatus] = useState('idle');
  const [printRequest, setPrintRequest] = useState(0);
  // 'idle' | 'printing' | 'success' | 'failed' | 'skipped'

  const isDeliveryOrder = useMemo(() => {
    const mode = String(lastOrder?.mode || '').trim().toLowerCase();
    if (mode === 'delivery') return true;

    const address = String(lastOrder?.direccion || '').trim().toLowerCase();
    return Boolean(address) &&
      address !== 'retiro' &&
      !address.includes('take away') &&
      !address.includes('local') &&
      !address.includes('salon') &&
      !address.includes('salón') &&
      !address.includes('comer');
  }, [lastOrder]);

  // Reset cuando cambia el modal / pedido
  useEffect(() => {
    if (!showFinished) {
      setPrintStatus('idle');
      setPrintRequest(0);
      return;
    }

    // si no corresponde imprimir o terminó de guardar, habilitamos
    if (showFinished && !isSaving) {
      setPrintStatus('skipped');
    }
  }, [showFinished, isSaving]);

  const canConfirm = !isSaving;

  const handleClose = () => {
    if (!canConfirm) return;
    dispatch(toggleFinishOrder(false));
    dispatch(toggleHome(true));
    dispatch(toggleOrders(false));
    dispatch(toggleTestOrders(false));
  };

  const handlePrintAndClose = () => {
    if (!canConfirm || !lastOrder) return;
    setPrintStatus('printing');
    setPrintRequest((request) => request + 1);
  };

  const message = isSaving
    ? 'Procesando pedido…'
    : printStatus === 'printing'
      ? 'Abriendo impresión…'
      : printStatus === 'success'
        ? 'Pedido creado e impreso ✅'
        : printStatus === 'failed'
          ? 'Pedido creado (no se imprimió) ⚠️'
          : 'Pedido creado con éxito';

  return (
    <Dialog slots={{ transition: Transition }} fullScreen open={showFinished} onClose={handleClose}>
      <Container>
        <div>
          {isSaving ? (
            <>
              <CircularProgress sx={{ mb: 2 }} />
              <Typography color="white">Procesando pedido…</Typography>
            </>
          ) : (
            <>
              <Zoom in={showFinished} style={{ transitionDelay: showFinished ? '200ms' : '0ms' }}>
                <CheckCircleIcon sx={{ fontSize: 120, color: 'white', mb: '0.2em' }} />
              </Zoom>

              <a>{message}</a>

              <ButtonFinished
                onClick={handleClose}
                disabled={!canConfirm}
                style={{
                  opacity: canConfirm ? 1 : 0.5,
                  pointerEvents: canConfirm ? 'auto' : 'none',
                }}
              >
                Volver al inicio
              </ButtonFinished>
              {isDeliveryOrder && (
                <ButtonFinished
                  onClick={handlePrintAndClose}
                  disabled={!canConfirm || printStatus === 'printing'}
                  style={{
                    marginTop: 10,
                    opacity: canConfirm && printStatus !== 'printing' ? 1 : 0.5,
                    pointerEvents: canConfirm && printStatus !== 'printing' ? 'auto' : 'none',
                  }}
                >
                  {printStatus === 'printing' ? 'Imprimiendo…' : 'Imprimir y cerrar'}
                </ButtonFinished>
              )}
            </>
          )}
        </div>
        {showFinished && status === 'succeeded' && lastOrder && isDeliveryOrder && (
          <PrintTicket58
            // clave para que no “remezcle” refs si cambia el pedido
            key={lastOrder?.id || lastOrder?.created || 'order'}
            order={lastOrder}
            autoPrint={false}
            printRequest={printRequest}
            debugPreview={false}
            onAfterPrint={() => {
              setPrintStatus('success');
              handleClose();
            }}
            onError={(err) => {
              console.error('Error imprimiendo (dialog):', err);
              setPrintStatus('failed');
              // no bloqueamos el flujo
              alert(
                '⚠️ No se pudo imprimir el ticket.\n\n' +
                  (err?.message || 'Error desconocido') +
                  '\n\nPodés continuar igual.'
              );
            }}
          />
        )}
      </Container>
    </Dialog>
  );
};

export default OrderFinished;
