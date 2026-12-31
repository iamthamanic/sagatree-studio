/**
 * AtlasThreeTopHud — Top-center matte flat bar (Back/Return/Edit, topBarExtra,
 * camera mode switcher) extracted from AtlasThreeWorkstation.tsx.
 */
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowUUpLeft, Compass, Cube, PencilSimple, PersonSimpleWalk } from '@phosphor-icons/react';
import type { AtlasMapScale, AtlasZoomLayerState } from '../../../../domains/world/atlas';
import type { AtlasThreeCameraMode } from '../../../../infrastructure/world/atlas-three';
import { useLocale } from '../../../../lib/i18n';

export function AtlasThreeTopHud(props: {
  readonly layersOpen: boolean;
  readonly toolsOpen: boolean;
  readonly onBackToTerraConaCity?: () => void;
  readonly isChildDocumentEditMode: boolean;
  readonly onReturnToWorld?: () => void;
  readonly hasParentMap: boolean;
  readonly onHierarchyBack?: () => void;
  readonly onTriggerSmoothOut: () => void;
  readonly canEdit: boolean;
  readonly hasRequestEditMap: boolean;
  readonly zoomLayerState: AtlasZoomLayerState;
  readonly onOpenMapForEditing: (mapId: string, placeId: string | null) => void;
  readonly topBarExtra?: ReactNode;
  readonly forcedTopDown: boolean;
  readonly mapScale: AtlasMapScale;
  readonly terraConaEnabled: boolean;
  readonly cameraMode: AtlasThreeCameraMode;
  readonly onSwitchCameraMode: (mode: AtlasThreeCameraMode) => void;
  readonly thirdPersonActive?: boolean;
  readonly onToggleThirdPerson?: () => void;
}) {
  const { t } = useLocale();
  return (
    <div
      className={`pointer-events-none order-3 ${
        props.layersOpen || props.toolsOpen ? 'hidden lg:flex' : 'flex'
      } w-full min-w-0 items-center justify-center @[68rem]/atlas-stage:order-2 @[68rem]/atlas-stage:w-auto @[68rem]/atlas-stage:flex-1`}
      data-atlas-workstation-topbar
    >
      <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border border-border bg-card p-1 @[68rem]/atlas-stage:flex-nowrap">
        {props.onBackToTerraConaCity ? (
          <button
            type="button"
            data-terra-cona-back-to-city
            className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg border border-primary/70 bg-primary/15 px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            title={t('editors.atlas.backToCityTitle')}
            onClick={props.onBackToTerraConaCity}
          >
            <ArrowLeft className="size-4 shrink-0" weight="regular" aria-hidden />
            <span>{t('editors.atlas.backToCity')}</span>
          </button>
        ) : props.isChildDocumentEditMode && props.onReturnToWorld ? (
          <button
            type="button"
            data-atlas-return-world
            className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg border border-primary/70 bg-primary/15 px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            title={t('editors.atlas.backToWorldTitle')}
            onClick={props.onReturnToWorld}
          >
            <ArrowUUpLeft className="size-3.5 shrink-0" aria-hidden />
            <span>{t('editors.atlas.backToWorld')}</span>
          </button>
        ) : props.hasParentMap && props.onHierarchyBack ? (
          <button
            type="button"
            className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg border border-border px-2 text-xs font-semibold text-foreground transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            title={t('editors.atlas.upLevelTitle')}
            onClick={props.onTriggerSmoothOut}
          >
            <ArrowUUpLeft className="size-3.5 shrink-0" aria-hidden />
            <span>{t('editors.atlas.upLevel')}</span>
          </button>
        ) : null}

        {!props.isChildDocumentEditMode &&
        props.canEdit &&
        props.hasRequestEditMap &&
        !props.zoomLayerState.isWorldRoot &&
        props.zoomLayerState.activeMapId ? (
          <button
            type="button"
            data-atlas-open-edit-focused
            className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg border border-primary/70 bg-primary/15 px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            title={t('editors.atlas.openEditFocusedTitle', { label: props.zoomLayerState.activeLabelDe })}
            onClick={() =>
              props.onOpenMapForEditing(
                props.zoomLayerState.activeMapId!,
                props.zoomLayerState.activePlaceId,
              )
            }
          >
            <PencilSimple className="size-3.5 shrink-0" aria-hidden />
            <span>{t('editors.atlas.edit')}</span>
          </button>
        ) : null}

        {props.topBarExtra}

        {!props.forcedTopDown ? (
          <>
            <div className="hidden h-5 w-px bg-border sm:block" aria-hidden />

            <div
              className="flex items-center rounded-lg border border-border bg-background p-0.5"
              role="group"
              aria-label={t('editors.atlas.cameraModeAria')}
            >
              {(
                [
                  { id: 'diorama-oblique', label: t('editors.atlas.cameraOverview'), Icon: Cube },
                  { id: 'ortho-topdown', label: t('editors.atlas.cameraTopDown'), Icon: Compass },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = !props.thirdPersonActive && props.cameraMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-atlas-camera-mode={id}
                    aria-pressed={active}
                    className={`flex min-h-11 min-w-11 items-center justify-center gap-1 whitespace-nowrap rounded-md px-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary @[84rem]/atlas-stage:px-2 @[84rem]/atlas-stage:text-xs ${
                      active
                        ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                        : 'text-foreground/80 hover:bg-accent hover:text-accent-foreground'
                    }`}
                    onClick={() => props.onSwitchCameraMode(id)}
                  >
                    <Icon className="size-3.5 shrink-0" weight="regular" aria-hidden />
                    <span>{label}</span>
                  </button>
                );
              })}
              {props.onToggleThirdPerson ? (
                <button
                  type="button"
                  data-atlas-camera-mode="third-person"
                  aria-pressed={Boolean(props.thirdPersonActive)}
                  title={`${t('editors.atlas.cameraWalk')} (V)`}
                  className={`flex min-h-11 min-w-11 items-center justify-center gap-1 whitespace-nowrap rounded-md px-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary @[84rem]/atlas-stage:px-2 @[84rem]/atlas-stage:text-xs ${
                    props.thirdPersonActive
                      ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                      : 'text-foreground/80 hover:bg-accent hover:text-accent-foreground'
                  }`}
                  onClick={props.onToggleThirdPerson}
                >
                  <PersonSimpleWalk className="size-3.5 shrink-0" weight="regular" aria-hidden />
                  <span>{t('editors.atlas.cameraWalk')}</span>
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
